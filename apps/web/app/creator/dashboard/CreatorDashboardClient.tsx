'use client'

import { useState } from 'react'
import Link from 'next/link'
import type { CreatorProfile, MarketplaceListing, MarketplaceItemStatus } from '@/lib/types/marketplace'
import PublishListingModal from '@/components/marketplace/PublishListingModal'

const STATUS_STYLES: Record<MarketplaceItemStatus, string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
  delisted: 'bg-slate-100 text-slate-500 border-slate-200',
}

export default function CreatorDashboardClient({
  profile,
  listings,
}: {
  profile: CreatorProfile
  listings: MarketplaceListing[]
}) {
  const [showPublish, setShowPublish] = useState(false)
  const [allListings, setAllListings] = useState(listings)

  const activeCount = allListings.filter(l => l.status === 'active').length
  const pendingCount = allListings.filter(l => l.status === 'pending').length
  const totalSales = profile.totalSales
  const totalRevenue = profile.totalRevenue
  const pendingPayout = profile.pendingPayout

  async function handleDelist(listingId: string) {
    const res = await fetch(`/api/marketplace/listings/${listingId}`, { method: 'DELETE' })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      throw new Error((body as any).error ?? `HTTP ${res.status}`)
    }
    setAllListings(prev => prev.map(l => l.id === listingId ? { ...l, status: 'delisted' as const } : l))
  }

  function handlePublished(listingId: string) {
    // Optimistically add a placeholder; page will rehydrate on next visit
    setAllListings(prev => [
      {
        id: listingId,
        itemType: 'bit',
        creatorId: profile.userId,
        title: 'New listing',
        priceUsd: 0,
        previewImages: [],
        tags: [],
        source: 'hand-crafted',
        commercialUse: true,
        compatiblePlatforms: [],
        status: 'pending',
        viewCount: 0,
        purchaseCount: 0,
        totalRevenue: 0,
        reviewCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      ...prev,
    ])
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Nav */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-slate-200/60 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/marketplace" className="text-sm text-slate-600 hover:text-blue-600 transition-colors">
              ← Marketplace
            </Link>
            <span className="text-slate-300">|</span>
            <span className="text-sm font-medium text-slate-700">Creator Dashboard</span>
          </div>
          <Link
            href={`/marketplace/creator/${profile.userId}`}
            className="text-xs text-slate-500 hover:text-blue-600 transition-colors"
            target="_blank"
          >
            View public profile →
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
        {/* Stripe Connect warning */}
        {!profile.stripeChargesEnabled && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4 flex items-start gap-3">
            <svg className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M4.93 4.93l14.14 14.14M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div>
              <p className="text-sm font-semibold text-amber-800">Payout account not set up</p>
              <p className="text-xs text-amber-700 mt-0.5">Complete Stripe onboarding to receive payouts. You can still publish listings.</p>
              <Link
                href="/creator/onboard"
                className="text-xs text-amber-800 underline font-medium mt-1 inline-block"
              >
                Complete setup →
              </Link>
            </div>
          </div>
        )}

        {/* Stats row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Active listings', value: activeCount },
            { label: 'Pending review', value: pendingCount },
            { label: 'Total sales', value: totalSales },
            { label: 'Pending payout', value: `$${pendingPayout.toFixed(2)}` },
          ].map(stat => (
            <div key={stat.label} className="bg-white rounded-2xl border border-slate-200 px-4 py-4 text-center">
              <p className="text-2xl font-bold text-slate-900">{stat.value}</p>
              <p className="text-xs text-slate-400 mt-1">{stat.label}</p>
            </div>
          ))}
        </div>

        {/* Revenue */}
        <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider">All-time revenue (your cut)</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">${totalRevenue.toFixed(2)}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-400">Commission rate</p>
            <p className="text-sm font-semibold text-slate-700 mt-1">{profile.commissionRate}% platform fee</p>
            <p className="text-xs text-slate-400">You keep {(100 - profile.commissionRate).toFixed(0)}%</p>
          </div>
        </div>

        {/* Listings table */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">
              Your Listings ({allListings.length})
            </h2>
            <button
              onClick={() => setShowPublish(true)}
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              New Listing
            </button>
          </div>

          {allListings.length === 0 ? (
            <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
              <p className="text-slate-400">No listings yet.</p>
              <button
                onClick={() => setShowPublish(true)}
                className="mt-3 text-sm text-blue-600 hover:text-blue-700 font-medium"
              >
                Publish your first listing →
              </button>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
              {allListings.map(listing => (
                <ListingRow key={listing.id} listing={listing} onDelist={handleDelist} />
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Publish modal */}
      {showPublish && (
        <PublishListingModal
          itemId=""
          itemType="bit"
          onClose={() => setShowPublish(false)}
          onPublished={handlePublished}
        />
      )}
    </div>
  )
}

function ListingRow({
  listing,
  onDelist,
}: {
  listing: MarketplaceListing
  onDelist: (id: string) => Promise<void>
}) {
  const [confirming, setConfirming] = useState(false)
  const [delisting, setDelisting] = useState(false)
  const [delistError, setDelistError] = useState<string | null>(null)
  const [showWarnings, setShowWarnings] = useState(false)

  const canDelist = listing.status !== 'delisted'
  const hasWarnings = (listing.integrityWarnings?.length ?? 0) > 0

  async function confirmDelist() {
    setDelisting(true)
    setDelistError(null)
    try {
      await onDelist(listing.id)
      setConfirming(false)
      setDelisting(false)
    } catch (err) {
      setDelistError(err instanceof Error ? err.message : 'Failed to delist. Please try again.')
      setDelisting(false)
      setConfirming(false)
    }
  }

  return (
    <div>
      <div className="flex items-center gap-4 px-4 py-3">
        {/* Thumbnail */}
        <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 shrink-0 overflow-hidden">
          {listing.previewImages[0] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={listing.previewImages[0]} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-300">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <p className="font-medium text-slate-800 truncate text-sm">{listing.title}</p>
          <div className="flex items-center gap-3 mt-0.5 text-xs text-slate-400">
            <span>${listing.priceUsd.toFixed(2)}</span>
            <span>{listing.purchaseCount} sold</span>
            <span>{listing.viewCount} views</span>
          </div>
        </div>

        {/* Status badge */}
        <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${STATUS_STYLES[listing.status]}`}>
          {listing.status.charAt(0).toUpperCase() + listing.status.slice(1)}
        </span>

        {/* Integrity warning badge */}
        {hasWarnings && (
          <button
            onClick={() => setShowWarnings(v => !v)}
            className="flex items-center gap-1 text-xs font-medium text-amber-600 bg-amber-50 border border-amber-200 px-2 py-1 rounded-full hover:bg-amber-100 transition-colors shrink-0"
            title="View integrity warnings"
          >
            ⚠ {listing.integrityWarnings!.length} warning{listing.integrityWarnings!.length > 1 ? 's' : ''}
          </button>
        )}

        {/* Rejected reason */}
        {listing.status === 'rejected' && listing.rejectionReason && (
          <span className="text-xs text-red-500 max-w-[140px] truncate" title={listing.rejectionReason}>
            {listing.rejectionReason}
          </span>
        )}

        {/* View link */}
        {listing.status === 'active' && (
          <Link
            href={`/marketplace/${listing.id}`}
            className="text-xs text-slate-500 hover:text-blue-600 border border-slate-200 hover:border-blue-300 px-2.5 py-1 rounded-lg transition-colors shrink-0"
          >
            View
          </Link>
        )}

        {/* Delist button */}
        {canDelist && !confirming && (
          <button
            onClick={() => setConfirming(true)}
            className="text-xs text-slate-500 hover:text-red-600 border border-slate-200 hover:border-red-300 px-2.5 py-1 rounded-lg transition-colors shrink-0"
          >
            Delist
          </button>
        )}
      </div>

      {/* Inline delist confirmation */}
      {confirming && (
        <div className="px-4 pb-3 flex items-center gap-3 bg-red-50 border-t border-red-100">
          <p className="text-xs text-red-700 flex-1">
            Delist this listing? Existing buyers keep access.
          </p>
          <button
            onClick={confirmDelist}
            disabled={delisting}
            className="text-xs font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 px-3 py-1 rounded-lg transition-colors"
          >
            {delisting ? 'Delisting…' : 'Confirm'}
          </button>
          <button
            onClick={() => { setConfirming(false); setDelistError(null) }}
            disabled={delisting}
            className="text-xs text-slate-500 hover:text-slate-700 border border-slate-200 px-3 py-1 rounded-lg transition-colors"
          >
            Cancel
          </button>
          {delistError && <p className="text-xs text-red-500">{delistError}</p>}
        </div>
      )}

      {/* Integrity warnings panel */}
      {showWarnings && hasWarnings && (
        <div className="px-4 pb-3 bg-amber-50 border-t border-amber-100">
          <p className="text-xs font-semibold text-amber-800 mb-1 mt-2">Integrity warnings</p>
          <ul className="space-y-1">
            {listing.integrityWarnings!.map((w, i) => (
              <li key={i} className="text-xs text-amber-700">• {w}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
