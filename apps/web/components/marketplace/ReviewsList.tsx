'use client'

/**
 * ReviewsList
 *
 * Displays paginated approved reviews for a marketplace listing.
 * Props: pass initialData from the server component to avoid an extra client round-trip.
 */

import { useState } from 'react'
import type { ListingReviewWithMeta, ReviewsResult } from '@/lib/types/marketplace'

interface ReviewsListProps {
  listingId: string
  initialReviews: ListingReviewWithMeta[]
  totalCount: number
}

function StarDisplay({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <svg
          key={star}
          className={`w-4 h-4 ${star <= rating ? 'text-amber-400' : 'text-slate-200'}`}
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
        </svg>
      ))}
    </div>
  )
}

function ReviewCard({ review }: { review: ListingReviewWithMeta }) {
  const date = new Date(review.createdAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {/* Avatar */}
          <div className="w-8 h-8 rounded-full bg-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
            {review.reviewerAvatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={review.reviewerAvatarUrl}
                alt={review.reviewerName ?? 'Reviewer'}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-xs font-semibold text-slate-400">
                {(review.reviewerName ?? 'A')[0].toUpperCase()}
              </span>
            )}
          </div>
          <div>
            <p className="text-sm font-medium text-slate-800 leading-tight">
              {review.reviewerName ?? 'Anonymous'}
            </p>
            <p className="text-xs text-slate-400">{date}</p>
          </div>
        </div>

        {/* Verified badge */}
        {review.isVerifiedPurchase && (
          <span className="shrink-0 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5">
            Verified purchase
          </span>
        )}
      </div>

      <StarDisplay rating={review.rating} />

      {review.reviewText && (
        <p className="text-sm text-slate-600 leading-relaxed">{review.reviewText}</p>
      )}
    </div>
  )
}

export default function ReviewsList({
  listingId,
  initialReviews,
  totalCount,
}: ReviewsListProps) {
  const [reviews, setReviews] = useState<ListingReviewWithMeta[]>(initialReviews)
  const [total, setTotal] = useState(totalCount)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)

  const hasMore = reviews.length < total

  async function loadMore() {
    if (loading) return
    setLoading(true)
    try {
      const nextPage = page + 1
      const res = await fetch(
        `/api/marketplace/reviews?listingId=${listingId}&page=${nextPage}`
      )
      if (!res.ok) return
      const data: ReviewsResult = await res.json()
      setReviews((prev) => [...prev, ...data.reviews])
      setTotal(data.total)
      setPage(nextPage)
    } finally {
      setLoading(false)
    }
  }

  if (total === 0) {
    return (
      <div className="text-center py-8 text-slate-400 text-sm">
        No reviews yet. Be the first to review this item!
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-700">
          Reviews <span className="text-slate-400 font-normal">({total})</span>
        </h3>
      </div>

      <div className="space-y-3">
        {reviews.map((review) => (
          <ReviewCard key={review.id} review={review} />
        ))}
      </div>

      {hasMore && (
        <button
          onClick={loadMore}
          disabled={loading}
          className="w-full py-2 text-sm text-blue-600 hover:text-blue-700 font-medium disabled:opacity-50 transition-colors"
        >
          {loading ? 'Loading…' : `Show more reviews (${total - reviews.length} remaining)`}
        </button>
      )}
    </div>
  )
}
