'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import type { FeedbackRow } from './page'

const CATEGORY_META: Record<string, { emoji: string; label: string; color: string }> = {
  bug:     { emoji: '🐛', label: 'Bug',     color: 'bg-red-50 text-red-700 ring-red-200' },
  feature: { emoji: '💡', label: 'Feature', color: 'bg-amber-50 text-amber-700 ring-amber-200' },
  design:  { emoji: '🎨', label: 'Design',  color: 'bg-purple-50 text-purple-700 ring-purple-200' },
  general: { emoji: '👋', label: 'General', color: 'bg-slate-50 text-slate-600 ring-slate-200' },
}

function Stars({ rating }: { rating: number | null }) {
  if (rating === null) return <span className="text-slate-300 text-xs">—</span>
  return (
    <span className="text-yellow-400 text-sm tracking-tight" aria-label={`${rating} out of 5`}>
      {'★'.repeat(rating)}
      <span className="text-slate-200">{'★'.repeat(5 - rating)}</span>
    </span>
  )
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

type FilterCategory = 'all' | 'bug' | 'feature' | 'design' | 'general'

export default function FeedbackClient({ feedback }: { feedback: FeedbackRow[] }) {
  const [filter, setFilter] = useState<FilterCategory>('all')
  const [search, setSearch] = useState('')

  const counts = useMemo(() => {
    const out: Record<string, number> = { all: feedback.length }
    for (const row of feedback) {
      out[row.category] = (out[row.category] ?? 0) + 1
    }
    return out
  }, [feedback])

  const avgRating = useMemo(() => {
    const rated = feedback.filter((r) => r.rating !== null)
    if (!rated.length) return null
    return (rated.reduce((s, r) => s + r.rating!, 0) / rated.length).toFixed(1)
  }, [feedback])

  const filtered = useMemo(() => {
    return feedback.filter((row) => {
      const matchCat = filter === 'all' || row.category === filter
      const q = search.toLowerCase()
      const matchSearch =
        !q || row.message.toLowerCase().includes(q) || row.page?.toLowerCase().includes(q)
      return matchCat && matchSearch
    })
  }, [feedback, filter, search])

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Nav */}
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-sm border-b border-slate-200/60 flex items-center justify-between px-6 h-14">
        <Link href="/admin" className="text-slate-800 font-bold text-base hover:text-blue-600 transition-colors">
          ← Admin
        </Link>
        <span className="text-xs font-semibold uppercase tracking-widest text-slate-400 bg-slate-100 px-3 py-1 rounded-full">
          Feedback
        </span>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-10">
        {/* Header */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end gap-4">
          <div>
            <h1 className="text-4xl font-black text-slate-900 mb-1">User Feedback</h1>
            <p className="text-slate-500">
              {feedback.length} submission{feedback.length !== 1 ? 's' : ''}
              {avgRating !== null && (
                <span className="ml-3 text-yellow-500 font-semibold">★ {avgRating} avg</span>
              )}
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-2 mb-5">
          {(['all', 'bug', 'feature', 'design', 'general'] as FilterCategory[]).map((cat) => {
            const meta = cat === 'all' ? null : CATEGORY_META[cat]
            return (
              <button
                key={cat}
                onClick={() => setFilter(cat)}
                className={`
                  px-3 py-1.5 rounded-full text-xs font-semibold transition-all ring-1
                  ${filter === cat
                    ? 'bg-blue-600 text-white ring-blue-600'
                    : 'bg-white text-slate-600 ring-slate-200 hover:ring-blue-300'}
                `}
              >
                {meta ? `${meta.emoji} ${meta.label}` : 'All'} ({counts[cat] ?? 0})
              </button>
            )
          })}

          <input
            type="text"
            placeholder="Search messages…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="ml-auto px-3 py-1.5 text-xs rounded-full border border-slate-200 bg-white focus:outline-none focus:ring-1 focus:ring-blue-300 text-slate-700 placeholder-slate-300 min-w-[160px]"
          />
        </div>

        {/* Table */}
        {filtered.length === 0 ? (
          <div className="text-center py-20 text-slate-400 text-sm">No submissions yet.</div>
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((row) => {
              const meta = CATEGORY_META[row.category]
              return (
                <div
                  key={row.id}
                  className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm hover:shadow-md transition-shadow"
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    {/* Left: badge + message */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ring-1 ${meta.color}`}>
                          {meta.emoji} {meta.label}
                        </span>
                        <Stars rating={row.rating} />
                        {row.page && (
                          <span className="text-xs text-slate-400 font-mono">{row.page}</span>
                        )}
                      </div>
                      <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                        {row.message}
                      </p>
                    </div>

                    {/* Right: meta */}
                    <div className="text-right shrink-0">
                      <div className="text-xs text-slate-400">{formatDate(row.created_at)}</div>
                      <div className="text-xs text-slate-300 mt-0.5 font-mono truncate max-w-[120px]">
                        {row.user_id.slice(0, 16)}…
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}
