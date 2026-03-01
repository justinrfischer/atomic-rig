/**
 * API Route: Single Marketplace Purchase Detail
 *
 * GET /api/marketplace/purchases/[purchaseId]
 *   — Returns a single purchase with listing snapshot + download eligibility.
 *   — Auth required; buyer must own the purchase (buyer_id = userId).
 */

import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import { canDownloadGLB } from '@/lib/ownershipChecker'

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ purchaseId: string }> }
) {
  try {
    const { userId, sessionClaims } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { purchaseId } = await params
    const supabase = getSupabaseAdmin()

    const { data: row, error } = await supabase
      .from('marketplace_purchases')
      .select(
        `id, item_id, buyer_id, creator_id,
         price_paid, platform_fee, creator_payout,
         stripe_payment_intent_id, payment_status,
         subscription_tier_at_purchase,
         download_count, last_download_at, purchased_at,
         marketplace_items (
           id, item_type, creator_id, title, price_usd,
           preview_images, tags, source, commercial_use,
           compatible_platforms, platform_stats, status
         )`
      )
      .eq('id', purchaseId)
      .eq('buyer_id', userId)
      .maybeSingle()

    if (error) {
      console.error('[purchases/[purchaseId]] query error:', error)
      return NextResponse.json({ error: 'Failed to fetch purchase' }, { status: 500 })
    }
    if (!row) {
      return NextResponse.json({ error: 'Purchase not found' }, { status: 404 })
    }

    // Compute download eligibility — pass alreadyOwns:true to skip the redundant DB query
    const glbEligibility = await canDownloadGLB(
      userId,
      row.item_id,
      (sessionClaims as Record<string, unknown>) ?? {},
      supabase,
      true
    )

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const item = (row as any).marketplace_items

    return NextResponse.json({
      purchase: {
        id: row.id,
        itemId: row.item_id,
        buyerId: row.buyer_id,
        creatorId: row.creator_id,
        pricePaid: Number(row.price_paid),
        platformFee: Number(row.platform_fee),
        creatorPayout: Number(row.creator_payout),
        stripePaymentIntentId: row.stripe_payment_intent_id ?? undefined,
        paymentStatus: row.payment_status,
        subscriptionTierAtPurchase: row.subscription_tier_at_purchase ?? 'free',
        downloadCount: row.download_count ?? 0,
        lastDownloadAt: row.last_download_at ?? undefined,
        purchasedAt: row.purchased_at,
      },
      listing: item
        ? {
            id: item.id,
            itemType: item.item_type,
            creatorId: item.creator_id,
            title: item.title,
            priceUsd: Number(item.price_usd),
            previewImages: item.preview_images ?? [],
            tags: item.tags ?? [],
            source: item.source ?? 'hand-crafted',
            commercialUse: item.commercial_use ?? true,
            compatiblePlatforms: item.compatible_platforms ?? [],
            platformStats: item.platform_stats ?? undefined,
            status: item.status,
          }
        : null,
      downloadEligibility: {
        glb: glbEligibility,
        r15fbx: {
          allowed: false,
          reason: 'format_unavailable',
          message: 'R15 FBX export coming in Phase 2.',
        },
      },
    })
  } catch (err) {
    console.error('[purchases/[purchaseId]] unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
