import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import { userOwnsListing } from '@/lib/ownershipChecker'
import type { MarketplaceListing, ListingReviewWithMeta } from '@/lib/types/marketplace'
import BuyButton from '@/components/marketplace/BuyButton'
import ReviewsList from '@/components/marketplace/ReviewsList'
import ListingDetailActions from '@/components/marketplace/ListingDetailActions'
import PurchaseBroadcast from '@/components/marketplace/PurchaseBroadcast'

const RANK_COLORS: Record<string, string> = {
  Excellent: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  Good: 'bg-green-100 text-green-700 border-green-200',
  Medium: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  Poor: 'bg-orange-100 text-orange-700 border-orange-200',
  VeryPoor: 'bg-red-100 text-red-700 border-red-200',
}

const TYPE_LABELS: Record<string, string> = {
  bit: 'Individual Bit',
  collection: 'Bit Collection',
  avatar: 'Full Avatar',
}

async function fetchListing(id: string): Promise<MarketplaceListing | null> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  try {
    const res = await fetch(`${appUrl}/api/marketplace/listings/${id}`, {
      next: { revalidate: 30 },
    })
    if (!res.ok) return null
    const data = await res.json()
    return data.listing ?? null
  } catch {
    return null
  }
}

async function fetchInitialReviews(
  listingId: string
): Promise<{ reviews: ListingReviewWithMeta[]; total: number }> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  try {
    const res = await fetch(
      `${appUrl}/api/marketplace/reviews?listingId=${listingId}&page=1`,
      { next: { revalidate: 60 } }
    )
    if (!res.ok) return { reviews: [], total: 0 }
    const data = await res.json()
    return { reviews: data.reviews ?? [], total: data.total ?? 0 }
  } catch {
    return { reviews: [], total: 0 }
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const listing = await fetchListing(id)
  if (!listing) return { title: 'Listing Not Found — Atomic Rig' }
  return {
    title: `${listing.title} — Atomic Rig Marketplace`,
    description: listing.description ?? `Buy ${listing.title} on Atomic Rig — VRChat-ready avatar parts.`,
    openGraph: {
      images: listing.previewImages[0] ? [{ url: listing.previewImages[0] }] : [],
    },
  }
}

export default async function ListingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ purchased?: string; cancelled?: string }>
}) {
  const { id } = await params
  const { purchased, cancelled } = await searchParams
  const listing = await fetchListing(id)

  if (!listing) notFound()

  // Check ownership server-side so BuyButton can show correct state
  const { userId } = await auth()
  let alreadyOwned = false
  let purchaseId: string | undefined

  if (userId) {
    const supabase = getSupabaseAdmin()
    alreadyOwned = await userOwnsListing(userId, listing.id, supabase)
    if (alreadyOwned) {
      // Fetch the purchase ID so we can surface the "Write a Review" button
      const { data: purchase } = await supabase
        .from('marketplace_purchases')
        .select('id')
        .eq('buyer_id', userId)
        .eq('item_id', listing.id)
        .eq('payment_status', 'completed')
        .maybeSingle()
      purchaseId = purchase?.id ?? undefined
    }
  }

  const [{ reviews: initialReviews, total: reviewTotal }] = await Promise.all([
    fetchInitialReviews(listing.id),
  ])

  const pcStats = listing.platformStats?.['vrchat-pc']
  const questStats = listing.platformStats?.['vrchat-quest']
  const thumbnail = listing.previewImages[0]

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Nav */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-slate-200/60 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
          <Link href="/marketplace" className="text-sm text-slate-600 hover:text-blue-600 transition-colors">
            ← Marketplace
          </Link>
          <span className="text-slate-300">|</span>
          <span className="text-sm text-slate-500 truncate">{listing.title}</span>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        {/* Purchase success banner */}
        {purchased && (
          <>
            {/* Notify the editor tab via localStorage so it reloads purchased bits/collections */}
            <PurchaseBroadcast listingId={listing.id} />
            <div className="mb-6 bg-green-50 border border-green-200 rounded-2xl px-5 py-4 text-green-800">
              <p className="font-semibold">Purchase complete!</p>
              <p className="text-sm mt-0.5 text-green-700">This item is now in your library. Visit <Link href="/marketplace/purchases" className="underline font-medium">My Purchases</Link> to download it.</p>
            </div>
          </>
        )}

        {/* Checkout cancelled banner */}
        {cancelled && (
          <div className="mb-6 bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4 text-amber-800">
            <p className="font-semibold">Checkout cancelled</p>
            <p className="text-sm mt-0.5 text-amber-700">No charge was made. You can try again whenever you&apos;re ready.</p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
          {/* Left — preview */}
          <div className="space-y-4">
            <div className="relative aspect-square rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
              {thumbnail ? (
                <Image
                  src={thumbnail}
                  alt={listing.title}
                  fill
                  className="object-cover"
                  sizes="(max-width: 768px) 100vw, 50vw"
                  priority
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-300">
                  <svg className="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10" />
                  </svg>
                </div>
              )}
              {listing.source === 'ai-generated' && (
                <span className="absolute top-3 right-3 text-xs font-medium px-2.5 py-1 rounded-full bg-violet-100 text-violet-700 border border-violet-200">
                  AI Generated
                </span>
              )}
            </div>

            {/* Additional images */}
            {listing.previewImages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {listing.previewImages.map((img, i) => (
                  <div key={i} className="relative w-16 h-16 shrink-0 rounded-lg overflow-hidden border border-slate-200">
                    <Image src={img} alt={`Preview ${i + 1}`} fill className="object-cover" sizes="64px" />
                  </div>
                ))}
              </div>
            )}

            {/* Platform compatibility */}
            {(pcStats || questStats) && (
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">Platform Compatibility</h3>
                <div className="space-y-2">
                  {pcStats && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-slate-600 font-medium">VRChat PC</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400">{pcStats.triCount?.toLocaleString()} tris</span>
                        {pcStats.rank && (
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${RANK_COLORS[pcStats.rank] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                            {pcStats.rank}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                  {questStats && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-slate-600 font-medium">VRChat Quest</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400">{questStats.triCount?.toLocaleString()} tris</span>
                        {questStats.rank && (
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${RANK_COLORS[questStats.rank] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                            {questStats.rank}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right — details + purchase */}
          <div className="space-y-5">
            {/* Type + title */}
            <div>
              <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                {TYPE_LABELS[listing.itemType] ?? listing.itemType}
              </span>
              <h1 className="text-2xl font-bold text-slate-900 mt-1 leading-tight">{listing.title}</h1>
            </div>

            {/* Creator card */}
            {listing.creatorName && (
              <Link
                href={`/marketplace/creator/${listing.creatorId}`}
                className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-white hover:border-blue-300 transition-colors"
              >
                <div className="w-9 h-9 rounded-full bg-slate-200 overflow-hidden shrink-0">
                  {listing.creatorAvatarUrl && (
                    <Image src={listing.creatorAvatarUrl} alt={listing.creatorName} width={36} height={36} className="object-cover" />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
                    {listing.creatorName}
                    {listing.creatorVerified && (
                      <svg className="w-4 h-4 text-blue-500" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">View creator profile →</p>
                </div>
              </Link>
            )}

            {/* Price + CTA */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-slate-900">${listing.priceUsd.toFixed(2)}</span>
                <span className="text-sm text-slate-400">one-time purchase</span>
              </div>

              {/* Commercial use flag */}
              {listing.commercialUse && (
                <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2 border border-emerald-200">
                  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Commercial use allowed (Dev tier required for published games)
                </div>
              )}

              <BuyButton
                listingId={listing.id}
                priceUsd={listing.priceUsd}
                alreadyOwned={alreadyOwned}
              />

              <Link
                href={`/?previewListing=${listing.id}`}
                className="block w-full text-center bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium py-2.5 rounded-xl transition-colors text-sm"
              >
                Try in Editor (preview)
              </Link>

              <div className="flex justify-between text-xs text-slate-400 pt-1">
                <span>{listing.purchaseCount} sold</span>
                {listing.averageRating && (
                  <span className="flex items-center gap-1">
                    <svg className="w-3 h-3 text-amber-400" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                    {listing.averageRating.toFixed(1)} ({listing.reviewCount})
                  </span>
                )}
              </div>
            </div>

            {/* Description */}
            {listing.description && (
              <div className="space-y-2">
                <h2 className="text-sm font-semibold text-slate-700">Description</h2>
                <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">{listing.description}</p>
              </div>
            )}

            {/* Tags */}
            {listing.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {listing.tags.map(tag => (
                  <Link
                    key={tag}
                    href={`/marketplace?q=${encodeURIComponent(tag)}`}
                    className="text-xs px-2.5 py-1 bg-slate-100 text-slate-600 rounded-full hover:bg-blue-50 hover:text-blue-700 transition-colors"
                  >
                    {tag}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Reviews + actions section (full width below the grid) */}
        <div className="mt-10 space-y-8">
          {/* Reviews */}
          <section>
            <ReviewsList
              listingId={listing.id}
              initialReviews={initialReviews}
              totalCount={reviewTotal}
            />
          </section>

          {/* Write review + report — client interactive */}
          <ListingDetailActions
            listingId={listing.id}
            listingTitle={listing.title}
            purchaseId={purchaseId}
            isSignedIn={!!userId}
          />
        </div>
      </main>
    </div>
  )
}
