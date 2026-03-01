/**
 * API Route: Download Gating
 *
 * POST /api/marketplace/listings/[id]/download
 *   Body: { format: 'glb' | 'r15fbx' }
 *
 * Checks:
 *   1. User is authenticated.
 *   2. User owns a completed purchase for this listing.
 *   3. User's current subscription tier permits the requested format:
 *        free    → blocked (upgrade prompt)
 *        pro     → GLB
 *        dev     → GLB + r15fbx (r15fbx deferred to Phase 2 — returns 501)
 *   4. Returns a short-lived signed Supabase Storage URL (24 h).
 *
 * Also increments download_count and sets last_download_at on the purchase row.
 *
 * Env flag: ENFORCE_DOWNLOAD_TIER_GATE=true activates the Pro tier gate for GLB.
 * Leave unset (or 'false') until subscription infrastructure is live.
 */

import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import { getSessionTier, hasRequiredTier } from '@/lib/auth'

const DOWNLOAD_URL_EXPIRES_SECONDS = 60 * 60 * 24 // 24 hours

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId, sessionClaims } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { id: listingId } = await params
    const body = await req.json().catch(() => ({}))
    const format: string = body.format ?? 'glb'

    if (!['glb', 'r15fbx'].includes(format)) {
      return NextResponse.json(
        { error: 'Invalid format. Supported values: glb, r15fbx.' },
        { status: 400 }
      )
    }

    const supabase = getSupabaseAdmin()

    // 1. Verify ownership
    const { data: purchase, error: purchaseErr } = await supabase
      .from('marketplace_purchases')
      .select('id, download_count')
      .eq('buyer_id', userId)
      .eq('item_id', listingId)
      .eq('payment_status', 'completed')
      .maybeSingle()

    if (purchaseErr) {
      console.error('[download] purchase query error:', purchaseErr)
      return NextResponse.json({ error: 'Failed to verify purchase' }, { status: 500 })
    }
    if (!purchase) {
      return NextResponse.json(
        { error: 'You do not own this item. Purchase it first.' },
        { status: 403 }
      )
    }

    // 2. Tier gate
    const claims = (sessionClaims as Record<string, unknown>) ?? {}
    const tier = getSessionTier(claims)

    if (format === 'r15fbx') {
      if (!hasRequiredTier(claims, 'dev')) {
        return NextResponse.json(
          {
            error: 'Dev plan required',
            message: 'Upgrade to the Dev plan to download R15 FBX files for Roblox.',
            requiredTier: 'dev',
          },
          { status: 403 }
        )
      }
      // R15 FBX pipeline not yet built — Phase 2
      return NextResponse.json(
        { error: 'R15 FBX export is not yet available. Coming in Phase 2.' },
        { status: 501 }
      )
    }

    // GLB gate (off by default until subscription infra is live)
    const ENFORCE_TIER_GATE = process.env.ENFORCE_DOWNLOAD_TIER_GATE === 'true'
    if (ENFORCE_TIER_GATE && !hasRequiredTier(claims, 'pro')) {
      return NextResponse.json(
        {
          error: 'Pro plan required',
          message: 'Upgrade to Pro to download GLB files for VRChat.',
          requiredTier: 'pro',
        },
        { status: 403 }
      )
    }

    // 3. Fetch listing title (for a friendly filename)
    const { data: listing } = await supabase
      .from('marketplace_items')
      .select('id, title')
      .eq('id', listingId)
      .maybeSingle()

    if (!listing) {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 })
    }

    // 4. Generate signed download URL
    //    Storage convention: marketplace-downloads/<listingId>/model.glb
    const storagePath = `marketplace-downloads/${listingId}/model.glb`
    const { data: signedData, error: signErr } = await supabase.storage
      .from('avatars')
      .createSignedUrl(storagePath, DOWNLOAD_URL_EXPIRES_SECONDS)

    if (signErr || !signedData?.signedUrl) {
      console.error('[download] signed URL creation error:', signErr)
      return NextResponse.json(
        {
          error:
            'Download file not yet available. The creator may still be processing the upload.',
        },
        { status: 404 }
      )
    }

    // 5. Track download count
    await supabase
      .from('marketplace_purchases')
      .update({
        download_count: (purchase.download_count ?? 0) + 1,
        last_download_at: new Date().toISOString(),
      })
      .eq('id', purchase.id)

    return NextResponse.json({
      downloadUrl: signedData.signedUrl,
      expiresIn: DOWNLOAD_URL_EXPIRES_SECONDS,
      filename: `${listing.title.replace(/[^a-z0-9]/gi, '_')}.glb`,
    })
  } catch (err) {
    console.error('[download] unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
