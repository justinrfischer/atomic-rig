import { auth } from '@clerk/nextjs/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import type { MarketplacePurchase, MarketplaceListingCard } from '@/lib/types/marketplace'
import PurchaseCard from '@/components/marketplace/PurchaseCard'

async function fetchPurchases(userId: string): Promise<MarketplacePurchase[]> {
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
         average_rating, review_count, created_at
       )`
    )
    .eq('buyer_id', userId)
    .eq('payment_status', 'completed')
    .order('purchased_at', { ascending: false })

  if (error) {
    console.error('[purchases page] query error:', error)
    return []
  }

  return (data ?? []).map((row: any) => {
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
}

export const metadata = {
  title: 'My Purchases — Atomic Rig',
}

export default async function MyPurchasesPage() {
  const { userId } = await auth()
  if (!userId) redirect('/sign-in?redirect_url=/marketplace/purchases')

  const purchases = await fetchPurchases(userId)

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Nav */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-slate-200/60 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
          <Link href="/marketplace" className="text-sm text-slate-600 hover:text-blue-600 transition-colors">
            ← Marketplace
          </Link>
          <span className="text-slate-300">|</span>
          <span className="text-sm font-medium text-slate-700">My Purchases</span>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-slate-900">My Purchases</h1>
          <span className="text-sm text-slate-400">{purchases.length} item{purchases.length !== 1 ? 's' : ''}</span>
        </div>

        {purchases.length === 0 ? (
          <div className="text-center py-20 space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto">
              <svg className="w-8 h-8 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
            </div>
            <p className="text-slate-500 font-medium">No purchases yet</p>
            <p className="text-sm text-slate-400">Browse the marketplace to find avatar parts.</p>
            <Link
              href="/marketplace"
              className="inline-block mt-2 text-sm text-blue-600 hover:text-blue-700 font-medium"
            >
              Browse marketplace →
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {purchases.map(purchase => (
              <PurchaseCard key={purchase.id} purchase={purchase} />
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
