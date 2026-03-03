/**
 * API Route: My Marketplace Purchases
 *
 * GET /api/marketplace/purchases
 *   — Returns all completed purchases for the authenticated buyer,
 *     each with a joined listing card snapshot.
 */

import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import type { MarketplacePurchase, MarketplaceListingCard } from '@/lib/types/marketplace'

export async function GET() {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const supabase = getSupabaseAdmin()

    const { data, error } = await supabase
      .from('marketplace_purchases')
      .select(
        `id, item_id, buyer_id, creator_id,
         price_paid, platform_fee, creator_payout,
         stripe_payment_intent_id, payment_status,
         download_count, last_download_at, purchased_at,
         marketplace_items (
           id, item_type, creator_id, title, price_usd,
           preview_images, tags, source, commercial_use,
           compatible_platforms, platform_stats, purchase_count,
           average_rating, review_count, created_at, bit_ids
         )`
      )
      .eq('buyer_id', userId)
      .eq('payment_status', 'completed')
      .order('purchased_at', { ascending: false })

    if (error) {
      console.error('[marketplace/purchases] query error:', error)
      return NextResponse.json({ error: 'Failed to fetch purchases' }, { status: 500 })
    }

    const purchases: MarketplacePurchase[] = (data ?? []).map((row: any) => {
      const item = row.marketplace_items

      const listing: MarketplaceListingCard | undefined = item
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
            purchaseCount: item.purchase_count ?? 0,
            averageRating: item.average_rating ? Number(item.average_rating) : undefined,
            reviewCount: item.review_count ?? 0,
            createdAt: item.created_at,
            // For collection listings, bit_ids[0] is the bit_collections row UUID
            collectionId: item.item_type === 'collection' ? (item.bit_ids?.[0] ?? undefined) : undefined,
          }
        : undefined

      return {
        id: row.id,
        itemId: row.item_id,
        buyerId: row.buyer_id,
        creatorId: row.creator_id,
        pricePaid: Number(row.price_paid),
        platformFee: Number(row.platform_fee),
        creatorPayout: Number(row.creator_payout),
        stripePaymentIntentId: row.stripe_payment_intent_id ?? undefined,
        paymentStatus: row.payment_status,
        downloadCount: row.download_count ?? 0,
        lastDownloadAt: row.last_download_at ?? undefined,
        purchasedAt: row.purchased_at,
        listing,
      }
    })

    return NextResponse.json({ purchases })
  } catch (err) {
    console.error('[marketplace/purchases] unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
