'use client'

/**
 * PurchaseCard
 *
 * Client component for a single purchase row on the My Purchases page.
 * Handles the "Write a Review" modal interaction and download.
 */

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import WriteReviewModal from '@/components/marketplace/WriteReviewModal'
import type { MarketplacePurchase, ListingReviewWithMeta } from '@/lib/types/marketplace'
import { ITEM_TYPE_SHORT_LABELS } from '@/lib/constants/marketplace'

interface PurchaseCardProps {
  purchase: MarketplacePurchase
}

export default function PurchaseCard({ purchase }: PurchaseCardProps) {
  const { listing } = purchase
  const [showReviewModal, setShowReviewModal] = useState(false)
  const [reviewSubmitted, setReviewSubmitted] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  async function handleDownload() {
    setDownloading(true)
    setDownloadError(null)
    try {
      const res = await fetch(`/api/marketplace/listings/${purchase.itemId}/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'glb' }),
      })
      const data = await res.json()
      if (!res.ok) {
        setDownloadError(data.message ?? data.error ?? 'Download failed')
        return
      }
      // Trigger browser download via a temporary anchor
      const a = document.createElement('a')
      a.href = data.downloadUrl
      a.download = data.filename ?? 'model.glb'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } catch {
      setDownloadError('Network error — please try again.')
    } finally {
      setDownloading(false)
    }
  }

  const thumbnail = listing?.previewImages[0]
  const purchasedDate = new Date(purchase.purchasedAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })

  function handleReviewSuccess(_review: ListingReviewWithMeta) {
    setReviewSubmitted(true)
    setShowReviewModal(false)
  }

  return (
    <>
      <div className="bg-white rounded-2xl border border-slate-200 p-4 hover:border-blue-300 transition-colors">
        <div className="flex items-center gap-4">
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
            <div className="flex items-center gap-2 flex-wrap">
              {listing?.itemType && (
                <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
                  {ITEM_TYPE_SHORT_LABELS[listing.itemType] ?? listing.itemType}
                </span>
              )}
              {listing?.source === 'ai-generated' && (
                <span className="text-xs text-violet-600 bg-violet-50 border border-violet-200 px-2 py-0.5 rounded-full">AI</span>
              )}
            </div>
            <p className="font-semibold text-slate-800 mt-0.5 truncate">
              {listing?.title ?? purchase.itemId}
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              Purchased {purchasedDate} · ${purchase.pricePaid.toFixed(2)}
            </p>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href={`/marketplace/${purchase.itemId}`}
              className="text-sm text-slate-600 hover:text-blue-600 border border-slate-200 hover:border-blue-300 px-3 py-1.5 rounded-lg transition-colors"
            >
              View
            </Link>
            <button
              onClick={handleDownload}
              disabled={downloading}
              className="text-sm bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white px-3 py-1.5 rounded-lg transition-colors font-medium"
            >
              {downloading ? '…' : 'Download'}
            </button>
          </div>
        </div>

        {/* Download error */}
        {downloadError && (
          <p className="mt-2 text-xs text-red-600">{downloadError}</p>
        )}

        {/* Write review row */}
        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
          {reviewSubmitted ? (
            <p className="text-xs text-emerald-600 font-medium">✓ Review submitted</p>
          ) : (
            <button
              onClick={() => setShowReviewModal(true)}
              className="text-xs text-blue-600 hover:text-blue-700 font-medium transition-colors"
            >
              ★ Write a review
            </button>
          )}
        </div>
      </div>

      {showReviewModal && listing && (
        <WriteReviewModal
          purchaseId={purchase.id}
          listingId={purchase.itemId}
          listingTitle={listing.title}
          onSuccess={handleReviewSuccess}
          onClose={() => setShowReviewModal(false)}
        />
      )}
    </>
  )
}
