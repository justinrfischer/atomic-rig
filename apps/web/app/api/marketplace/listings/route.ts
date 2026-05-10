/**
 * API Route: Marketplace Listings
 *
 * GET  /api/marketplace/listings  — Creator's own listings (auth required)
 * POST /api/marketplace/listings  — Create a new listing (auth required)
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { clerkClient } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import { sanitisePlatformStats, isListingPublishable } from '@/lib/marketplaceValidator'
import { computeIntegrityWarnings } from '@/lib/marketplaceIntegrity'
import type { CreateListingRequest, MarketplaceListing } from '@/lib/types/marketplace'
import { sendEmail } from '@/lib/emailClient'
import { listingSubmittedEmail, listingApprovedEmail } from '@/lib/emailTemplates'

// ---------------------------------------------------------------------------
// GET — creator's own listings
// ---------------------------------------------------------------------------

export async function GET() {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const supabase = getSupabaseAdmin()

    const { data, error } = await supabase
      .from('marketplace_items')
      .select(`
        id, item_type, creator_id, title, description, price_usd,
        preview_images, tags, category, source, commercial_use,
        compatible_platforms, platform_stats,
        bit_id, bit_ids, avatar_id,
        status, rejection_reason,
        view_count, purchase_count, total_revenue,
        average_rating, review_count,
        created_at, updated_at, approved_at
      `)
      .eq('creator_id', userId)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('[marketplace/listings GET] Supabase error:', error)
      return NextResponse.json({ error: 'Failed to fetch listings' }, { status: 500 })
    }

    const listings = (data ?? []).map(rowToListing)

    // Attach integrity warnings (best-effort — failures are non-fatal)
    let integrityMap = new Map<string, string[]>()
    try {
      integrityMap = await computeIntegrityWarnings(listings, supabase)
    } catch (warnErr) {
      console.error('[marketplace/listings GET] integrity warnings skipped:', warnErr)
    }
    const listingsWithWarnings = listings.map((l: MarketplaceListing) => ({
      ...l,
      ...(integrityMap.has(l.id) ? { integrityWarnings: integrityMap.get(l.id) } : {}),
    }))

    return NextResponse.json({ listings: listingsWithWarnings })
  } catch (error) {
    console.error('[marketplace/listings GET] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ---------------------------------------------------------------------------
// POST — create a new listing
// ---------------------------------------------------------------------------

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    let body: Partial<CreateListingRequest>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }

    const {
      itemType,
      itemId,
      title,
      description,
      priceUsd,
      tags,
      source = 'hand-crafted',
      commercialUse = true,
      previewImages = [],
      platformStats,
      meshFingerprint,
    } = body

    // --- Basic validation ---------------------------------------------------
    if (!itemType || !['bit', 'collection', 'avatar'].includes(itemType)) {
      return NextResponse.json({ error: 'itemType must be bit, collection, or avatar' }, { status: 400 })
    }
    if (!itemId || typeof itemId !== 'string') {
      return NextResponse.json({ error: 'itemId is required' }, { status: 400 })
    }
    if (!title || typeof title !== 'string' || title.trim().length < 3) {
      return NextResponse.json({ error: 'title must be at least 3 characters' }, { status: 400 })
    }
    if (priceUsd === undefined || typeof priceUsd !== 'number' || priceUsd < 0) {
      return NextResponse.json({ error: 'priceUsd must be a non-negative number' }, { status: 400 })
    }
    // platformStats is optional for bits and collections (creators listing outside the editor
    // don't have a live scene to validate). It is required for avatar listings.
    const hasStats = platformStats && typeof platformStats === 'object' && Object.keys(platformStats).length > 0

    if (itemType === 'avatar' && !hasStats) {
      return NextResponse.json({ error: 'platformStats is required for avatar listings. Use the editor export flow to validate your avatar before listing.' }, { status: 400 })
    }

    if (hasStats) {
      // --- Server-side sanity check on client-submitted platform stats -----
      const statsError = sanitisePlatformStats(platformStats as Record<string, unknown>)
      if (statsError) {
        return NextResponse.json({ error: `Invalid platformStats: ${statsError}` }, { status: 400 })
      }

      if (!isListingPublishable(platformStats as Record<string, unknown>)) {
        return NextResponse.json(
          { error: 'No compatible platform target passed validation. Fix the errors reported by the validator before listing.' },
          { status: 400 }
        )
      }
    }

    const supabase = getSupabaseAdmin()

    // --- Creator account check ---------------------------------------------
    const { data: creator } = await supabase
      .from('creator_accounts')
      .select('user_id, terms_accepted')
      .eq('user_id', userId)
      .maybeSingle()

    if (!creator?.terms_accepted) {
      return NextResponse.json(
        { error: 'Complete creator onboarding and accept the terms of service before listing items.' },
        { status: 403 }
      )
    }

    // --- Ownership check: does this user own the referenced item? ----------
    let ownershipError: string | null = null
    try {
      ownershipError = await verifyItemOwnership(userId, itemType, itemId, supabase)
    } catch (err) {
      console.error('[marketplace/listings POST] Ownership check error:', err)
      return NextResponse.json({ error: 'Failed to verify item ownership' }, { status: 500 })
    }
    if (ownershipError) {
      return NextResponse.json({ error: ownershipError }, { status: 403 })
    }

    // --- Duplicate fingerprint check ---------------------------------------
    if (meshFingerprint) {
      const { data: duplicate } = await supabase
        .from('marketplace_items')
        .select('id, title')
        .eq('mesh_fingerprint', meshFingerprint)
        .not('status', 'eq', 'delisted')
        .maybeSingle()

      if (duplicate) {
        return NextResponse.json(
          {
            error: 'A listing with an identical mesh fingerprint already exists.',
            duplicateListingId: duplicate.id,
          },
          { status: 409 }
        )
      }
    }

    // --- Derive compatible platforms from stats ----------------------------
    const compatiblePlatforms = hasStats
      ? Object.entries(platformStats as Record<string, unknown>)
          .filter(([, result]) => (result as any)?.passed)
          .map(([platform]) => platform)
      : []

    // --- Build item references -------------------------------------------
    const itemRefs: Record<string, unknown> = {}
    if (itemType === 'bit') itemRefs.bit_id = itemId
    if (itemType === 'collection') itemRefs.bit_ids = [itemId] // caller may pass array
    if (itemType === 'avatar') itemRefs.avatar_id = itemId

    // Auto-populate preview_images from source item thumbnail when caller omits them
    let resolvedPreviewImages: string[] = previewImages ?? []
    if (resolvedPreviewImages.length === 0) {
      const srcTable = itemType === 'bit' ? 'bits'
        : itemType === 'collection' ? 'bit_collections'
        : 'avatars'
      const { data: srcItem } = await supabase
        .from(srcTable)
        .select('thumbnail_url')
        .eq('id', itemId)
        .maybeSingle()
      if ((srcItem as any)?.thumbnail_url) resolvedPreviewImages = [(srcItem as any).thumbnail_url]
    }

    // --- Insert listing ---------------------------------------------------
    // MVP: auto-approve if creator has >= 5 successful sales (auto_approve flag)
    // Otherwise status = 'pending' until admin approves.
    const { data: autoApprove } = await supabase
      .from('creator_accounts')
      .select('auto_approve')
      .eq('user_id', userId)
      .maybeSingle()

    const initialStatus = autoApprove?.auto_approve ? 'active' : 'pending'

    const insertRow = {
      item_type: itemType,
      creator_id: userId,
      title: title.trim(),
      description: description?.trim() || null,
      price_usd: priceUsd,
      preview_images: resolvedPreviewImages,
      tags: tags ?? [],
      source,
      commercial_use: commercialUse,
      compatible_platforms: compatiblePlatforms,
      platform_stats: hasStats ? platformStats : null,
      mesh_fingerprint: meshFingerprint || null,
      status: initialStatus,
      ...(initialStatus === 'active' ? { approved_at: new Date().toISOString() } : {}),
      ...itemRefs,
    }

    const { data: newListing, error: insertError } = await supabase
      .from('marketplace_items')
      .insert(insertRow)
      .select()
      .single()

    if (insertError) {
      console.error('[marketplace/listings POST] Insert error:', insertError)
      return NextResponse.json({ error: 'Failed to create listing' }, { status: 500 })
    }

    // Send notification email (fire-and-forget)
    try {
      const clerk = await clerkClient()
      const user = await clerk.users.getUser(userId)
      const creatorEmail = user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)
        ?.emailAddress
      const creatorName = user.firstName || creatorEmail?.split('@')[0] || 'there'
      if (creatorEmail) {
        const emailData = { creatorName, listingTitle: newListing.title, listingId: newListing.id }
        const { subject, html } = initialStatus === 'pending'
          ? listingSubmittedEmail(emailData)
          : listingApprovedEmail(emailData)
        sendEmail({ to: creatorEmail, subject, html }).catch((err) =>
          console.error('[marketplace/listings POST] Failed to send listing email:', err),
        )
      }
    } catch (err) {
      console.error('[marketplace/listings POST] Failed to look up creator for email:', err)
    }

    return NextResponse.json(
      {
        listing: rowToListing(newListing),
        status: initialStatus,
        platformStats,
        message:
          initialStatus === 'active'
            ? 'Your listing is live!'
            : 'Your listing is pending review and will go live once approved.',
      },
      { status: 201 }
    )
  } catch (error) {
    console.error('[marketplace/listings POST] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Verify the authenticated user owns the referenced source item */
async function verifyItemOwnership(
  userId: string,
  itemType: string,
  itemId: string,
  supabase: ReturnType<typeof getSupabaseAdmin>
): Promise<string | null> {
  if (itemType === 'collection') {
    const { data } = await supabase
      .from('bit_collections')
      .select('id, user_id')
      .eq('id', itemId)
      .maybeSingle()
    if (!data) return 'Collection not found.'
    if (data.user_id !== userId) return 'You do not own this collection.'
    return null
  }

  if (itemType === 'bit') {
    const { data } = await supabase
      .from('bits')
      .select('id, user_id')
      .eq('id', itemId)
      .maybeSingle()
    if (!data) return 'Bit not found.'
    if (data.user_id !== userId) return 'You do not own this bit.'
    return null
  }

  if (itemType === 'avatar') {
    const { data } = await supabase
      .from('avatars')
      .select('id, user_id')
      .eq('id', itemId)
      .maybeSingle()
    if (!data) return 'Avatar not found.'
    if (data.user_id !== userId) return 'You do not own this avatar.'
    return null
  }

  return 'Unknown item type.'
}

/** Map a Supabase DB row to a MarketplaceListing object */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowToListing(row: any): MarketplaceListing {
  return {
    id: row.id,
    itemType: row.item_type,
    creatorId: row.creator_id,
    title: row.title,
    description: row.description ?? undefined,
    priceUsd: Number(row.price_usd),
    previewImages: row.preview_images ?? [],
    tags: row.tags ?? [],
    category: row.category ?? undefined,
    source: row.source ?? 'hand-crafted',
    commercialUse: row.commercial_use ?? true,
    compatiblePlatforms: row.compatible_platforms ?? [],
    platformStats: row.platform_stats ?? undefined,
    bitId: row.bit_id ?? undefined,
    bitIds: row.bit_ids ?? undefined,
    avatarId: row.avatar_id ?? undefined,
    status: row.status,
    rejectionReason: row.rejection_reason ?? undefined,
    viewCount: row.view_count ?? 0,
    purchaseCount: row.purchase_count ?? 0,
    totalRevenue: Number(row.total_revenue ?? 0),
    averageRating: row.average_rating != null ? Number(row.average_rating) : undefined,
    reviewCount: row.review_count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    approvedAt: row.approved_at ?? undefined,
  }
}
