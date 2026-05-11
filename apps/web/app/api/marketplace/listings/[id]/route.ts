/**
 * API Route: Single Marketplace Listing
 *
 * GET    /api/marketplace/listings/[id]  — Public: full listing detail
 * PATCH  /api/marketplace/listings/[id]  — Auth required: update own listing
 * DELETE /api/marketplace/listings/[id]  — Auth required: soft-delist own listing
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import type { MarketplaceListing, UpdateListingRequest } from '@/lib/types/marketplace'

// ---------------------------------------------------------------------------
// GET — public listing detail
// ---------------------------------------------------------------------------

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const supabase = getSupabaseAdmin()

    const { data, error } = await supabase
      .from('marketplace_items')
      .select(`
        id, item_type, creator_id, title, description, price_usd,
        preview_images, model_urls, bit_id, bit_ids, avatar_id,
        tags, category, source, commercial_use,
        compatible_platforms, platform_stats, mesh_fingerprint,
        status, rejection_reason,
        view_count, purchase_count, total_revenue,
        average_rating, review_count,
        created_at, updated_at, approved_at
      `)
      .eq('id', id)
      .maybeSingle()

    if (error) {
      console.error('[marketplace/listings/[id] GET] Supabase error:', error)
      return NextResponse.json({ error: 'Failed to fetch listing' }, { status: 500 })
    }

    if (!data) {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 })
    }

    // Non-active listings are only visible to their creator
    if (data.status !== 'active') {
      const { userId } = await auth()
      if (userId !== data.creator_id) {
        return NextResponse.json({ error: 'Listing not found' }, { status: 404 })
      }
    }

    // Increment view count asynchronously (fire-and-forget; don't wait)
    supabase
      .from('marketplace_items')
      .update({ view_count: (data.view_count ?? 0) + 1 })
      .eq('id', id)
      .then(() => undefined)
      .catch(() => undefined)

    // Fetch creator account separately (no FK constraint between marketplace_items and creator_accounts)
    let creatorAccount: { display_name?: string; avatar_url?: string; is_verified?: boolean } | null = null
    if (data.creator_id) {
      const { data: ca } = await supabase
        .from('creator_accounts')
        .select('display_name, avatar_url, is_verified')
        .eq('user_id', data.creator_id)
        .maybeSingle()
      creatorAccount = ca ?? null
    }

    // Thumbnail fallback — if listing has no preview_images, pull from source item
    let resolvedImages: string[] = data.preview_images ?? []
    if (resolvedImages.length === 0) {
      const refId: string | undefined = data.bit_id ?? data.bit_ids?.[0] ?? data.avatar_id
      if (refId) {
        const srcTable = data.item_type === 'bit' ? 'bits'
          : data.item_type === 'collection' ? 'bit_collections'
          : 'avatars'
        // Select data JSONB too so we can fall back to the embedded thumbnail
        // for collections that were saved before thumbnail_url was populated.
        const { data: srcItem } = await supabase
          .from(srcTable)
          .select('thumbnail_url, data')
          .eq('id', refId)
          .maybeSingle()
        const thumb = (srcItem as any)?.thumbnail_url || (srcItem as any)?.data?.thumbnail
        if (thumb) resolvedImages = [thumb]
      }
    }

    // For collection listings: always fetch collection data for preview
    let collectionData: import('@/lib/bitCollectionSchema').BitCollectionSchema | undefined
    if (data.item_type === 'collection' && data.bit_ids?.[0]) {
      const { data: collRow } = await supabase
        .from('bit_collections')
        .select('data')
        .eq('id', data.bit_ids[0])
        .maybeSingle()
      if (collRow?.data) collectionData = collRow.data as import('@/lib/bitCollectionSchema').BitCollectionSchema
    }

    const listing: MarketplaceListing = {
      id: data.id,
      itemType: data.item_type,
      creatorId: data.creator_id,
      creatorName: creatorAccount?.display_name ?? undefined,
      creatorAvatarUrl: creatorAccount?.avatar_url ?? undefined,
      creatorVerified: creatorAccount?.is_verified ?? false,
      title: data.title,
      description: data.description ?? undefined,
      priceUsd: Number(data.price_usd),
      previewImages: resolvedImages,
      modelUrls: (data as any).model_urls ?? undefined,
      bitId: data.bit_id ?? undefined,
      bitIds: data.bit_ids ?? undefined,
      avatarId: data.avatar_id ?? undefined,
      tags: data.tags ?? [],
      category: data.category ?? undefined,
      source: data.source ?? 'hand-crafted',
      commercialUse: data.commercial_use ?? true,
      compatiblePlatforms: data.compatible_platforms ?? [],
      platformStats: data.platform_stats ?? undefined,
      status: data.status,
      rejectionReason: data.rejection_reason ?? undefined,
      viewCount: data.view_count ?? 0,
      purchaseCount: data.purchase_count ?? 0,
      totalRevenue: Number(data.total_revenue ?? 0),
      averageRating: data.average_rating != null ? Number(data.average_rating) : undefined,
      reviewCount: data.review_count ?? 0,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      approvedAt: data.approved_at ?? undefined,
      collectionData,
    }

    return NextResponse.json({ listing })
  } catch (error) {
    console.error('[marketplace/listings/[id] GET] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ---------------------------------------------------------------------------
// PATCH — update own listing
// ---------------------------------------------------------------------------

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { id } = await params
    const supabase = getSupabaseAdmin()

    // Check ownership
    const { data: existing } = await supabase
      .from('marketplace_items')
      .select('id, creator_id, status')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 })
    }

    if (existing.creator_id !== userId) {
      return NextResponse.json({ error: 'You do not own this listing' }, { status: 403 })
    }

    let body: Partial<UpdateListingRequest>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }

    const { title, description, priceUsd, tags, status } = body

    // Validate: creators can only delist (not self-approve)
    if (status !== undefined && status !== 'delisted') {
      return NextResponse.json(
        { error: 'Creators can only set status to "delisted".' },
        { status: 400 }
      )
    }

    // Build update object
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (title !== undefined) {
      if (typeof title !== 'string' || title.trim().length < 3) {
        return NextResponse.json({ error: 'title must be at least 3 characters' }, { status: 400 })
      }
      updates.title = title.trim()
    }
    if (description !== undefined) updates.description = description?.trim() || null
    if (priceUsd !== undefined) {
      if (typeof priceUsd !== 'number' || priceUsd < 0) {
        return NextResponse.json({ error: 'priceUsd must be a non-negative number' }, { status: 400 })
      }
      updates.price_usd = priceUsd
    }
    if (tags !== undefined) updates.tags = tags
    if (status !== undefined) updates.status = status

    const { data: updated, error: updateError } = await supabase
      .from('marketplace_items')
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    if (updateError) {
      console.error('[marketplace/listings/[id] PATCH] Update error:', updateError)
      return NextResponse.json({ error: 'Failed to update listing' }, { status: 500 })
    }

    return NextResponse.json({ listing: updated })
  } catch (error) {
    console.error('[marketplace/listings/[id] PATCH] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ---------------------------------------------------------------------------
// DELETE — soft-delist (cannot delete if has purchases)
// ---------------------------------------------------------------------------

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { id } = await params
    const supabase = getSupabaseAdmin()

    // Check ownership
    const { data: existing } = await supabase
      .from('marketplace_items')
      .select('id, creator_id, purchase_count')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 })
    }

    if (existing.creator_id !== userId) {
      return NextResponse.json({ error: 'You do not own this listing' }, { status: 403 })
    }

    // Soft delete: set status = 'delisted' regardless of whether purchases exist
    const { error: deleteError } = await supabase
      .from('marketplace_items')
      .update({ status: 'delisted', updated_at: new Date().toISOString() })
      .eq('id', id)

    if (deleteError) {
      console.error('[marketplace/listings/[id] DELETE] Error:', deleteError)
      return NextResponse.json({ error: 'Failed to delist listing' }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      message:
        (existing.purchase_count ?? 0) > 0
          ? 'Listing delisted. Existing buyers retain access.'
          : 'Listing delisted.',
    })
  } catch (error) {
    console.error('[marketplace/listings/[id] DELETE] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
