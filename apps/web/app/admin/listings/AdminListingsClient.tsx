'use client'

import { useState } from 'react'
import Link from 'next/link'

interface PendingListing {
  id: string
  item_type: string
  creator_id: string
  title: string
  description: string | null
  price_usd: number
  preview_images: string[]
  tags: string[]
  source: string
  platform_stats: Record<string, unknown> | null
  compatible_platforms: string[]
  status: string
  created_at: string
}

interface RecentListing {
  id: string
  item_type: string
  creator_id: string
  title: string
  price_usd: number
  status: string
  updated_at: string
}

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
  delisted: 'bg-slate-100 text-slate-500 border-slate-200',
}

const TYPE_LABELS: Record<string, string> = {
  bit: 'Bit',
  collection: 'Collection',
  avatar: 'Avatar',
}

export default function AdminListingsClient({
  pending,
  recent,
}: {
  pending: PendingListing[]
  recent: RecentListing[]
}) {
  const [listings, setListings] = useState(pending)
  const [rejecting, setRejecting] = useState<string | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [loading, setLoading] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function moderate(id: string, action: 'approve' | 'reject') {
    setError(null)
    setLoading(id)
    try {
      const body: Record<string, string> = { action }
      if (action === 'reject') body.rejectionReason = rejectionReason.trim()

      const res = await fetch(`/api/admin/marketplace/listings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Failed to moderate listing')
        return
      }
      setListings(prev => prev.filter(l => l.id !== id))
      setRejecting(null)
      setRejectionReason('')
    } catch {
      setError('Network error — please try again.')
    } finally {
      setLoading(null)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-slate-200/60 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/editor" className="text-sm text-slate-600 hover:text-blue-600 transition-colors">
              ← Editor
            </Link>
            <span className="text-slate-300">|</span>
            <span className="text-sm font-medium text-slate-700">Admin — Review Listings</span>
          </div>
          <span className="text-xs font-semibold bg-red-50 text-red-600 border border-red-200 px-2.5 py-1 rounded-full">
            Admin Only
          </span>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-10">
        {/* Error banner */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl">
            {error}
          </div>
        )}

        {/* Pending listings */}
        <section>
          <div className="flex items-center gap-3 mb-5">
            <h2 className="text-xl font-bold text-slate-900">Pending Review</h2>
            <span className="text-sm font-semibold bg-amber-100 text-amber-700 border border-amber-200 px-2.5 py-0.5 rounded-full">
              {listings.length}
            </span>
          </div>

          {listings.length === 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-sm">
              No pending listings — queue is clear ✓
            </div>
          )}

          <div className="space-y-4">
            {listings.map(listing => (
              <div
                key={listing.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
              >
                <div className="flex items-start gap-4 p-5">
                  {/* Thumbnail */}
                  <div className="w-16 h-16 rounded-xl bg-slate-100 border border-slate-200 shrink-0 overflow-hidden">
                    {listing.preview_images[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={listing.preview_images[0]} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-300 text-xs">
                        No img
                      </div>
                    )}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start gap-2 flex-wrap">
                      <h3 className="font-semibold text-slate-900 text-base">{listing.title}</h3>
                      <span className="text-xs font-medium bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">
                        {TYPE_LABELS[listing.item_type] ?? listing.item_type}
                      </span>
                      <span className="text-xs font-medium bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full">
                        {listing.source === 'ai-generated' ? 'AI-Generated' : 'Hand-Crafted'}
                      </span>
                    </div>

                    {listing.description && (
                      <p className="text-sm text-slate-500 mt-1 line-clamp-2">{listing.description}</p>
                    )}

                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-slate-400">
                      <span className="font-semibold text-slate-700">${Number(listing.price_usd).toFixed(2)}</span>
                      <span>Creator: <code className="text-xs bg-slate-100 px-1 rounded">{listing.creator_id.slice(0, 12)}…</code></span>
                      <span>Submitted {new Date(listing.created_at).toLocaleDateString()}</span>
                      {listing.compatible_platforms.length > 0 && (
                        <span>Platforms: {listing.compatible_platforms.join(', ')}</span>
                      )}
                    </div>

                    {listing.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {listing.tags.slice(0, 8).map(tag => (
                          <span key={tag} className="text-xs bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded">
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Platform stats summary */}
                    {listing.platform_stats && Object.keys(listing.platform_stats).length > 0 && (
                      <div className="mt-2 flex gap-3 flex-wrap">
                        {Object.entries(listing.platform_stats).map(([platform, stats]: [string, any]) => (
                          <span
                            key={platform}
                            className={`text-xs px-2 py-0.5 rounded-full border font-medium ${
                              stats?.passed
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-red-50 text-red-600 border-red-200'
                            }`}
                          >
                            {platform}: {stats?.rank ?? (stats?.passed ? '✓' : '✗')}
                            {stats?.triCount != null && ` · ${stats.triCount.toLocaleString()} tris`}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Action buttons */}
                  <div className="flex flex-col gap-2 shrink-0">
                    <Link
                      href={`/marketplace/${listing.id}`}
                      target="_blank"
                      className="text-xs text-slate-500 hover:text-blue-600 border border-slate-200 hover:border-blue-300 px-3 py-1.5 rounded-lg transition-colors text-center"
                    >
                      Preview
                    </Link>
                    <button
                      onClick={() => moderate(listing.id, 'approve')}
                      disabled={loading === listing.id}
                      className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-3 py-1.5 rounded-lg transition-colors"
                    >
                      {loading === listing.id ? '…' : 'Approve'}
                    </button>
                    <button
                      onClick={() => setRejecting(rejecting === listing.id ? null : listing.id)}
                      disabled={loading === listing.id}
                      className="text-xs font-semibold bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 px-3 py-1.5 rounded-lg transition-colors"
                    >
                      Reject
                    </button>
                  </div>
                </div>

                {/* Rejection reason input */}
                {rejecting === listing.id && (
                  <div className="border-t border-slate-100 bg-red-50/60 px-5 py-4 flex items-end gap-3">
                    <div className="flex-1 space-y-1.5">
                      <label className="text-xs font-medium text-slate-700">
                        Rejection reason <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        rows={2}
                        value={rejectionReason}
                        onChange={e => setRejectionReason(e.target.value)}
                        placeholder="Explain why this listing was rejected (visible to creator)…"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400 resize-none"
                      />
                    </div>
                    <button
                      onClick={() => moderate(listing.id, 'reject')}
                      disabled={!rejectionReason.trim() || loading === listing.id}
                      className="text-sm font-semibold bg-red-600 hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed text-white px-4 py-2 rounded-xl transition-colors shrink-0"
                    >
                      {loading === listing.id ? 'Rejecting…' : 'Confirm Reject'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Recently moderated */}
        {recent.length > 0 && (
          <section>
            <h2 className="text-base font-bold text-slate-700 mb-4">Recently Moderated (last 3 days)</h2>
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
              {recent.map(item => (
                <div key={item.id} className="flex items-center gap-4 px-5 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{item.title}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {TYPE_LABELS[item.item_type] ?? item.item_type} · ${Number(item.price_usd).toFixed(2)} · {new Date(item.updated_at).toLocaleDateString()}
                    </p>
                  </div>
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full border shrink-0 ${STATUS_STYLES[item.status]}`}>
                    {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
                  </span>
                  {item.status === 'active' && (
                    <Link
                      href={`/marketplace/${item.id}`}
                      target="_blank"
                      className="text-xs text-slate-400 hover:text-blue-600 transition-colors shrink-0"
                    >
                      View →
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
