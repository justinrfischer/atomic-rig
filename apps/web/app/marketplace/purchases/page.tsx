import { auth } from '@clerk/nextjs/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import type { MarketplacePurchase, MarketplaceListingCard } from '@/lib/types/marketplace'

const TYPE_LABELS: Record<string, string> = {
  bit: 'Bit',
  collection: 'Collection',
  avatar: 'Avatar',
}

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
              <PurchaseRow key={purchase.id} purchase={purchase} />
            ))}
          </div>
        )}
      </main>
    </div>
  )
}

function PurchaseRow({ purchase }: { purchase: MarketplacePurchase }) {
  const { listing } = purchase
  const thumbnail = listing?.previewImages[0]
  const purchasedDate = new Date(purchase.purchasedAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-4 hover:border-blue-300 transition-colors">
      {/* Thumbnail */}
      <div className="w-16 h-16 rounded-xl bg-slate-100 overflow-hidden shrink-0 border border-slate-200">
        {thumbnail ? (
          <Image
            src={thumbnail}
            alt={listing?.title ?? 'Item'}
            width={64}
            height={64}
            className="object-cover w-full h-full"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-300">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          {listing?.itemType && (
            <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
              {TYPE_LABELS[listing.itemType] ?? listing.itemType}
            </span>
          )}
          {listing?.source === 'ai-generated' && (
            <span className="text-xs text-violet-600 bg-violet-50 border border-violet-200 px-2 py-0.5 rounded-full">AI</span>
          )}
        </div>
        <p className="font-semibold text-slate-800 mt-0.5 truncate">
          {listing?.title ?? purchase.itemId}
        </p>
        <p className="text-xs text-slate-400 mt-0.5">Purchased {purchasedDate} · ${purchase.pricePaid.toFixed(2)}</p>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <Link
          href={`/marketplace/${purchase.itemId}`}
          className="text-sm text-slate-600 hover:text-blue-600 border border-slate-200 hover:border-blue-300 px-3 py-1.5 rounded-lg transition-colors"
        >
          View
        </Link>
        {/* Download will be fully gated in Phase 4.3 */}
        <Link
          href={`/api/marketplace/listings/${purchase.itemId}/download`}
          className="text-sm bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg transition-colors font-medium"
        >
          Download
        </Link>
      </div>
    </div>
  )
}
