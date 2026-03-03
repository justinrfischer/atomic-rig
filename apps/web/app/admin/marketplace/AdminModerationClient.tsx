'use client'

/**
 * AdminModerationClient
 *
 * Client shell for the admin moderation page — handles tab switching
 * and optimistic removal of moderated listings/dismissed reports.
 */

import { useState } from 'react'
import Link from 'next/link'
import AdminListingRow from '@/components/admin/AdminListingRow'
import type { AdminListingRow as AdminListingRowType } from '@/lib/types/marketplace'

interface PendingReport {
  id: string
  listingId: string
  listingTitle: string
  reporterId: string
  reason: string
  details?: string
  createdAt: string
}

const REASON_LABELS: Record<string, string> = {
  spam: 'Spam / Duplicate',
  copyright: 'Copyright / IP',
  inappropriate: 'Inappropriate',
  other: 'Other',
}

interface Props {
  initialPendingListings: AdminListingRowType[]
  initialPendingReports: PendingReport[]
}

export default function AdminModerationClient({
  initialPendingListings,
  initialPendingReports,
}: Props) {
  const [tab, setTab] = useState<'listings' | 'reports'>('listings')
  const [listings, setListings] = useState(initialPendingListings)
  const [reports, setReports] = useState(initialPendingReports)
  const [dismissingReport, setDismissingReport] = useState<string | null>(null)

  function handleListingModerated(id: string) {
    setListings((prev) => prev.filter((l) => l.id !== id))
  }

  async function dismissReport(reportId: string) {
    setDismissingReport(reportId)
    try {
      // Fire-and-forget dismiss — update status to 'reviewed' in DB
      // This uses the Supabase admin client via a lightweight API endpoint
      await fetch(`/api/admin/marketplace/reports/${reportId}/dismiss`, {
        method: 'PATCH',
      })
      setReports((prev) => prev.filter((r) => r.id !== reportId))
    } finally {
      setDismissingReport(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <div className="flex items-center gap-4 border-b border-slate-200">
        <button
          onClick={() => setTab('listings')}
          className={`pb-3 px-1 text-sm font-medium transition-colors border-b-2 -mb-px ${
            tab === 'listings'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Pending Listings
          {listings.length > 0 && (
            <span className="ml-1.5 bg-amber-100 text-amber-700 text-xs font-semibold px-1.5 py-0.5 rounded-full">
              {listings.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setTab('reports')}
          className={`pb-3 px-1 text-sm font-medium transition-colors border-b-2 -mb-px ${
            tab === 'reports'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Pending Reports
          {reports.length > 0 && (
            <span className="ml-1.5 bg-red-100 text-red-700 text-xs font-semibold px-1.5 py-0.5 rounded-full">
              {reports.length}
            </span>
          )}
        </button>
      </div>

      {/* Listings tab */}
      {tab === 'listings' && (
        <div className="space-y-3">
          {listings.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <p className="text-lg font-medium">No pending listings</p>
              <p className="text-sm mt-1">All clear! Check back later.</p>
            </div>
          ) : (
            <>
              <p className="text-xs text-slate-500">{listings.length} listing{listings.length !== 1 ? 's' : ''} awaiting review</p>
              {listings.map((listing) => (
                <AdminListingRow
                  key={listing.id}
                  listing={listing}
                  onModerated={(id) => handleListingModerated(id)}
                />
              ))}
            </>
          )}
        </div>
      )}

      {/* Reports tab */}
      {tab === 'reports' && (
        <div className="space-y-3">
          {reports.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <p className="text-lg font-medium">No pending reports</p>
              <p className="text-sm mt-1">All clear!</p>
            </div>
          ) : (
            <>
              <p className="text-xs text-slate-500">{reports.length} report{reports.length !== 1 ? 's' : ''} awaiting review</p>
              {reports.map((report) => (
                <div
                  key={report.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold uppercase tracking-wider text-red-600 bg-red-50 border border-red-200 rounded-full px-2 py-0.5">
                          {REASON_LABELS[report.reason] ?? report.reason}
                        </span>
                      </div>
                      <Link
                        href={`/marketplace/${report.listingId}`}
                        target="_blank"
                        className="text-sm font-semibold text-slate-800 hover:text-blue-600 transition-colors mt-1 block"
                      >
                        {report.listingTitle} ↗
                      </Link>
                      <p className="text-xs text-slate-400 mt-0.5 font-mono">Reporter: {report.reporterId}</p>
                    </div>
                    <span className="text-xs text-slate-400 shrink-0">
                      {new Date(report.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  {report.details && (
                    <p className="text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 leading-relaxed">
                      {report.details}
                    </p>
                  )}

                  <div className="flex gap-2">
                    <Link
                      href={`/marketplace/${report.listingId}`}
                      target="_blank"
                      className="flex-1 text-center py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium transition-colors"
                    >
                      View Listing ↗
                    </Link>
                    <button
                      onClick={() => dismissReport(report.id)}
                      disabled={dismissingReport === report.id}
                      className="flex-1 py-2 rounded-xl bg-slate-800 text-white text-sm font-medium hover:bg-slate-700 disabled:opacity-50 transition-colors"
                    >
                      {dismissingReport === report.id ? 'Dismissing…' : 'Dismiss'}
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}
