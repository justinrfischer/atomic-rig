'use client'

/**
 * AdminListingRow
 *
 * Client component for a single pending listing row in the admin moderation table.
 * Handles approve / reject interactions with optimistic UI.
 */

import { useState } from 'react'
import Image from 'next/image'
import type { AdminListingRow as AdminListingRowType } from '@/lib/types/marketplace'

const RANK_COLORS: Record<string, string> = {
  Excellent: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  Good: 'bg-green-100 text-green-700 border-green-200',
  Medium: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  Poor: 'bg-orange-100 text-orange-700 border-orange-200',
  VeryPoor: 'bg-red-100 text-red-700 border-red-200',
}

const TYPE_LABELS: Record<string, string> = {
  bit: 'Bit',
  collection: 'Collection',
  avatar: 'Avatar',
}

interface AdminListingRowProps {
  listing: AdminListingRowType
  onModerated: (id: string, action: 'approve' | 'reject') => void
}

export default function AdminListingRow({ listing, onModerated }: AdminListingRowProps) {
  const [showReject, setShowReject] = useState(false)
  const [rejectionReason, setRejectionReason] = useState('')
  const [loading, setLoading] = useState<'approve' | 'reject' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const pcStats = listing.platformStats?.['vrchat-pc']
  const questStats = listing.platformStats?.['vrchat-quest']
  const thumbnail = listing.previewImages[0]

  async function handleApprove() {
    setLoading('approve')
    setError(null)
    try {
      const res = await fetch(`/api/admin/marketplace/listings/${listing.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve' }),
      })
      if (!res.ok) {
        const data = await res.json()
        setError(data.error ?? 'Failed to approve')
        return
      }
      onModerated(listing.id, 'approve')
    } catch {
      setError('Network error')
    } finally {
      setLoading(null)
    }
  }

  async function handleReject() {
    if (!rejectionReason.trim()) {
      setError('Please enter a rejection reason.')
      return
    }
    setLoading('reject')
    setError(null)
    try {
      const res = await fetch(`/api/admin/marketplace/listings/${listing.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reject', rejectionReason: rejectionReason.trim() }),
      })
      if (!res.ok) {
        const data = await res.json()
        setError(data.error ?? 'Failed to reject')
        return
      }
      onModerated(listing.id, 'reject')
    } catch {
      setError('Network error')
    } finally {
      setLoading(null)
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
      <div className="flex gap-4">
        {/* Thumbnail */}
        <div className="relative w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
          {thumbnail ? (
            <Image src={thumbnail} alt={listing.title} fill className="object-cover" sizes="64px" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-300">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10" />
              </svg>
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-2 flex-wrap">
            <h3 className="text-sm font-semibold text-slate-800 truncate">{listing.title}</h3>
            <span className="shrink-0 text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200">
              {TYPE_LABELS[listing.itemType] ?? listing.itemType}
            </span>
            {listing.source === 'ai-generated' && (
              <span className="shrink-0 text-xs px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 border border-violet-200">
                AI Generated
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {listing.creatorName ? (
              <span>by <span className="font-medium text-slate-700">{listing.creatorName}</span></span>
            ) : (
              <span className="font-mono text-slate-400">{listing.creatorId.substring(0, 16)}…</span>
            )}
            {listing.creatorEmail && (
              <span className="ml-1 text-slate-400">({listing.creatorEmail})</span>
            )}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            ${(listing.priceUsd).toFixed(2)} ·{' '}
            {new Date(listing.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            {listing.reportCount ? (
              <span className="ml-2 text-orange-600 font-medium">⚠ {listing.reportCount} report{listing.reportCount !== 1 ? 's' : ''}</span>
            ) : null}
          </p>
        </div>

        {/* Price */}
        <div className="shrink-0 text-right">
          <p className="text-sm font-bold text-slate-900">${listing.priceUsd.toFixed(2)}</p>
        </div>
      </div>

      {/* Platform stats */}
      {(pcStats || questStats) && (
        <div className="flex flex-wrap gap-2 text-xs">
          {pcStats && (
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
              <span className="text-slate-500">PC:</span>
              <span>{pcStats.triCount?.toLocaleString()} tris</span>
              {pcStats.rank && (
                <span className={`px-1.5 py-0.5 rounded-full border text-xs ${RANK_COLORS[pcStats.rank] ?? ''}`}>
                  {pcStats.rank}
                </span>
              )}
              {!pcStats.passed && <span className="text-red-600 font-medium">✕ Fail</span>}
            </div>
          )}
          {questStats && (
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
              <span className="text-slate-500">Quest:</span>
              <span>{questStats.triCount?.toLocaleString()} tris</span>
              {questStats.rank && (
                <span className={`px-1.5 py-0.5 rounded-full border text-xs ${RANK_COLORS[questStats.rank] ?? ''}`}>
                  {questStats.rank}
                </span>
              )}
              {!questStats.passed && <span className="text-red-600 font-medium">✕ Fail</span>}
            </div>
          )}
        </div>
      )}

      {/* Error */}
      {error && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {/* Reject reason input */}
      {showReject && (
        <div className="space-y-2">
          <label className="text-xs font-medium text-slate-700">Rejection reason (sent to creator)</label>
          <textarea
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            placeholder="Explain why this listing is being rejected…"
            rows={2}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400 resize-none"
          />
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2 pt-1">
        <button
          onClick={handleApprove}
          disabled={!!loading}
          className="flex-1 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors"
        >
          {loading === 'approve' ? 'Approving…' : '✓ Approve'}
        </button>

        {showReject ? (
          <>
            <button
              onClick={handleReject}
              disabled={!!loading}
              className="flex-1 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50 transition-colors"
            >
              {loading === 'reject' ? 'Rejecting…' : 'Confirm Reject'}
            </button>
            <button
              onClick={() => { setShowReject(false); setRejectionReason(''); setError(null) }}
              disabled={!!loading}
              className="py-2 px-3 rounded-xl border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            onClick={() => setShowReject(true)}
            disabled={!!loading}
            className="flex-1 py-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold hover:bg-red-100 disabled:opacity-50 transition-colors"
          >
            ✕ Reject
          </button>
        )}
      </div>
    </div>
  )
}
