'use client'

/**
 * ListingDetailActions
 *
 * Client component for interactive actions on the listing detail page:
 * - "Write a Review" button (only shown to verified purchasers)
 * - "Report this listing" link (shown to all signed-in users)
 *
 * Mounted as a child of the server-rendered listing detail page.
 */

import { useState } from 'react'
import WriteReviewModal from './WriteReviewModal'
import ReportListingModal from './ReportListingModal'
import type { ListingReviewWithMeta } from '@/lib/types/marketplace'

interface ListingDetailActionsProps {
  listingId: string
  listingTitle: string
  /** Set if the current user has a verified purchase for this listing */
  purchaseId?: string
  isSignedIn: boolean
}

export default function ListingDetailActions({
  listingId,
  listingTitle,
  purchaseId,
  isSignedIn,
}: ListingDetailActionsProps) {
  const [showReviewModal, setShowReviewModal] = useState(false)
  const [showReportModal, setShowReportModal] = useState(false)
  const [reviewSubmitted, setReviewSubmitted] = useState(false)

  function handleReviewSuccess(_review: ListingReviewWithMeta) {
    setReviewSubmitted(true)
    setShowReviewModal(false)
  }

  return (
    <>
      <div className="flex items-center justify-between pt-2 border-t border-slate-200">
        {/* Write review */}
        <div>
          {purchaseId && !reviewSubmitted && (
            <button
              onClick={() => setShowReviewModal(true)}
              className="text-sm font-medium text-blue-600 hover:text-blue-700 transition-colors"
            >
              ★ Write a review
            </button>
          )}
          {reviewSubmitted && (
            <p className="text-sm text-emerald-600 font-medium">✓ Review submitted — thank you!</p>
          )}
        </div>

        {/* Report link */}
        {isSignedIn && (
          <button
            onClick={() => setShowReportModal(true)}
            className="text-xs text-slate-400 hover:text-red-500 transition-colors"
          >
            Report this listing
          </button>
        )}
      </div>

      {/* Modals */}
      {showReviewModal && purchaseId && (
        <WriteReviewModal
          purchaseId={purchaseId}
          listingId={listingId}
          listingTitle={listingTitle}
          onSuccess={handleReviewSuccess}
          onClose={() => setShowReviewModal(false)}
        />
      )}

      {showReportModal && (
        <ReportListingModal
          listingId={listingId}
          listingTitle={listingTitle}
          onClose={() => setShowReportModal(false)}
        />
      )}
    </>
  )
}
