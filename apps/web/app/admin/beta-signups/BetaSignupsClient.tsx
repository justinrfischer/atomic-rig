'use client'

import { useState, useMemo, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import type { BetaSignupRow } from './page'

const STATUS_STYLES: Record<string, string> = {
  pending:  'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  denied:   'bg-red-50 text-red-600 border-red-200',
}

const STATUS_LABELS: Record<string, string> = {
  pending:  'Pending',
  approved: 'Approved',
  denied:   'Denied',
}

export default function BetaSignupsClient({
  signups: initialSignups,
  fetchError,
}: {
  signups: BetaSignupRow[]
  fetchError: string | null
}) {
  const router = useRouter()
  const [isRefreshing, startRefresh] = useTransition()
  const [signups, setSignups] = useState<BetaSignupRow[]>(initialSignups)
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'denied'>('pending')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [clerkWarnings, setClerkWarnings] = useState<{ email: string; error?: string }[]>([])
  const [search, setSearch] = useState('')
  const [grantingEmail, setGrantingEmail] = useState<string | null>(null)
  const [clerkIdInput, setClerkIdInput] = useState('')
  const [grantLoading, setGrantLoading] = useState(false)
  const [lookupLoading, setLookupLoading] = useState(false)
  const [lookupResult, setLookupResult] = useState<{
    found: boolean
    clerkUserId?: string
    email?: string
    tier?: string | null
  } | null>(null)

  const filtered = useMemo(() => {
    let rows = filter === 'all' ? signups : signups.filter((r) => r.status === filter)
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      rows = rows.filter(
        (r) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q),
      )
    }
    return rows
  }, [signups, filter, search])

  const counts = useMemo(() => ({
    all:      signups.length,
    pending:  signups.filter((r) => r.status === 'pending').length,
    approved: signups.filter((r) => r.status === 'approved').length,
    denied:   signups.filter((r) => r.status === 'denied').length,
  }), [signups])

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  function toggleAll() {
    if (selected.size === filtered.length) {
      setSelected(new Set())
    } else {
      setSelected(new Set(filtered.map((r) => r.id)))
    }
  }

  async function resendEmail(overrideIds?: string[]) {
    const ids = overrideIds ?? [...selected]
    if (!ids.length) return
    setLoading(true)
    setSuccessMsg('')
    setErrorMsg('')

    try {
      const res = await fetch('/api/admin/beta-signups/resend-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Failed')
      const detail = data.failed > 0 && data.errors?.length
        ? ` — error: ${data.errors[0]}`
        : ''
      setSuccessMsg(
        `Intro email resent to ${data.sent} signup${data.sent !== 1 ? 's' : ''}${data.failed > 0 ? ` (${data.failed} failed${detail})` : ''}.`,
      )
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  async function sendMigrationEmail(overrideIds?: string[]) {
    const ids = overrideIds ?? [...selected]
    if (!ids.length) return
    setLoading(true)
    setSuccessMsg('')
    setErrorMsg('')

    try {
      const res = await fetch('/api/admin/beta-signups/send-migration-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Failed')
      const detail = data.failed > 0 && data.errors?.length
        ? ` — error: ${data.errors[0]}`
        : ''
      setSuccessMsg(
        `Migration email sent to ${data.sent} signup${data.sent !== 1 ? 's' : ''}${data.failed > 0 ? ` (${data.failed} failed${detail})` : ''}.`,
      )
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  async function applyStatus(status: 'approved' | 'denied' | 'pending', overrideIds?: string[]) {
    const ids = overrideIds ?? [...selected]
    if (!ids.length) return
    setLoading(true)
    setSuccessMsg('')
    setErrorMsg('')

    try {
      const res = await fetch('/api/admin/beta-signups', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, status }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Failed')

      // Update local state
      setSignups((prev) =>
        prev.map((r) => (ids.includes(r.id) ? { ...r, status } : r)),
      )
      setSelected(new Set())
      setSuccessMsg(
        `${ids.length} signup${ids.length > 1 ? 's' : ''} marked as ${status}.`,
      )

      // Surface any Clerk grant failures
      if (status === 'approved' && data.clerkResults) {
        const failed = (data.clerkResults as { email: string; tierSet: boolean; error?: string }[])
          .filter((r) => !r.tierSet)
        setClerkWarnings(failed)
      } else {
        setClerkWarnings([])
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  async function grantTierById(email: string) {
    const clerkUserId = clerkIdInput.trim()
    if (!clerkUserId) return
    setGrantLoading(true)
    try {
      const res = await fetch('/api/admin/grant-beta-tier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clerkUserId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Failed')
      setClerkWarnings((prev) => prev.filter((w) => w.email !== email))
      setGrantingEmail(null)
      setClerkIdInput('')
      setLookupResult(null)
      setSuccessMsg(`Tier granted to Clerk user ${data.clerkUserId}${data.email ? ` (${data.email})` : ''}.`)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Grant failed')
    } finally {
      setGrantLoading(false)
    }
  }

  async function openGrantPanel(email: string) {
    const isOpen = grantingEmail === email
    setGrantingEmail(isOpen ? null : email)
    setClerkIdInput('')
    setLookupResult(null)
    if (isOpen) return

    // Auto-lookup Clerk user by email
    setLookupLoading(true)
    try {
      const res = await fetch(`/api/admin/beta-signups/lookup-clerk?email=${encodeURIComponent(email)}`)
      const data = await res.json()
      setLookupResult(data)
      if (data.found && data.clerkUserId) {
        setClerkIdInput(data.clerkUserId)
      }
    } catch {
      setLookupResult({ found: false })
    } finally {
      setLookupLoading(false)
    }
  }

  const TABS = ['all', 'pending', 'approved', 'denied'] as const

  return (
    <div className="min-h-screen bg-slate-50">
      {/* ── Nav ── */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-sm border-b border-slate-200/60 flex items-center justify-between px-6 h-14">
        <div className="flex items-center gap-3">
          <Link href="/editor" className="text-slate-800 font-bold text-base hover:text-blue-600 transition-colors">
            Atomic Rig
          </Link>
          <span className="text-slate-300">/</span>
          <Link href="/admin" className="text-slate-500 text-sm font-medium hover:text-blue-600 transition-colors">Admin</Link>
          <span className="text-slate-300">/</span>
          <span className="text-slate-700 text-sm font-semibold">Beta Signups</span>
        </div>
        <div className="flex items-center gap-3 text-sm text-slate-500">
          <Link href="/admin/marketplace" className="hover:text-blue-600 transition-colors">Marketplace</Link>
          <Link href="/admin/beta-signups" className="text-blue-600 font-semibold">Beta Signups</Link>
          <button
            onClick={() => startRefresh(() => router.refresh())}
            disabled={isRefreshing}
            className="ml-1 flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-blue-600 disabled:opacity-50 transition-colors"
            title="Reload signups"
          >
            <svg className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            {isRefreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-10">
        {/* ── Header ── */}
        <div className="mb-8">
          <h1 className="text-3xl font-black text-slate-900 mb-1">Beta Signups</h1>
          <p className="text-slate-500 text-sm">
            Review requests and approve who gets early access to Atomic Rig.
          </p>
        </div>

        {/* ── Fetch error banner ── */}
        {fetchError && (
          <div className="mb-6 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
            <strong>Failed to load signups from the database:</strong> {fetchError}.
            Use the Refresh button in the header to try again.
          </div>
        )}

        {/* ── Stats strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => { setFilter(t); setSelected(new Set()) }}
              className={`rounded-2xl border px-5 py-4 text-left transition-all ${
                filter === t
                  ? 'bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-200'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-blue-200'
              }`}
            >
              <p className={`text-2xl font-black ${filter === t ? 'text-white' : 'text-slate-900'}`}>
                {counts[t]}
              </p>
              <p className={`text-xs font-semibold capitalize mt-0.5 ${filter === t ? 'text-blue-100' : 'text-slate-400'}`}>
                {t}
              </p>
            </button>
          ))}
        </div>

        {/* ── Toolbar ── */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 px-5 py-4 border-b border-slate-100">
            {/* Search */}
            <div className="relative flex-1 w-full">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                id="beta-signups-search"
                name="beta-signups-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or email…"
                className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-blue-400 focus:ring-2 focus:ring-blue-100 focus:outline-none transition"
              />
            </div>

            {/* Bulk actions */}
            {selected.size > 0 && (
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="text-xs text-slate-500 font-medium">{selected.size} selected</span>
                <button
                  onClick={() => applyStatus('approved')}
                  disabled={loading}
                  className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold px-4 py-2 rounded-xl transition"
                >
                  ✓ Approve
                </button>
                <button
                  onClick={() => applyStatus('denied')}
                  disabled={loading}
                  className="flex items-center gap-1.5 bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-xs font-bold px-4 py-2 rounded-xl transition"
                >
                  ✗ Deny
                </button>
                <button
                  onClick={() => applyStatus('pending')}
                  disabled={loading}
                  className="flex items-center gap-1.5 bg-slate-200 hover:bg-slate-300 disabled:opacity-50 text-slate-700 text-xs font-bold px-4 py-2 rounded-xl transition"
                >
                  Reset
                </button>
                <button
                  onClick={() => resendEmail()}
                  disabled={loading}
                  className="flex items-center gap-1.5 bg-blue-100 hover:bg-blue-200 disabled:opacity-50 text-blue-700 text-xs font-bold px-4 py-2 rounded-xl transition"
                >
                  ✉ Resend Intro
                </button>
                <button
                  onClick={() => sendMigrationEmail()}
                  disabled={loading}
                  className="flex items-center gap-1.5 bg-violet-100 hover:bg-violet-200 disabled:opacity-50 text-violet-700 text-xs font-bold px-4 py-2 rounded-xl transition"
                >
                  ✉ Migration Email
                </button>
              </div>
            )}
          </div>

          {/* ── Feedback banners ── */}
          {successMsg && (
            <div className="mx-5 mt-4 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
              ✓ {successMsg}
            </div>
          )}
          {errorMsg && (
            <div className="mx-5 mt-4 text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              {errorMsg}
            </div>
          )}

          {clerkWarnings.length > 0 && (
            <div className="mx-5 mt-4 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 space-y-2">
              <p className="font-semibold">⚠ {clerkWarnings.length} user{clerkWarnings.length !== 1 ? 's haven\'t' : ' hasn\'t'} created a Clerk account yet — beta tier will be granted automatically when they sign up using the same email. No action needed.</p>
              <p className="text-amber-600">If they sign up with a different email, use &ldquo;Grant Tier&rdquo; to set it manually by Clerk user ID.</p>
              <ul className="list-disc list-inside space-y-0.5">
                {clerkWarnings.map((w) => (
                  <li key={w.email}>
                    <span className="font-mono">{w.email}</span>
                    {w.error && <span className="text-amber-600 ml-2">— {w.error}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* ── Table ── */}
          {filtered.length === 0 ? (
            <div className="py-20 text-center text-slate-400 text-sm">
              No signups in this view.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs text-slate-400 uppercase tracking-wider">
                  <th className="px-5 py-3 text-left w-10">
                    <input
                      type="checkbox"
                      checked={selected.size === filtered.length && filtered.length > 0}
                      onChange={toggleAll}
                      className="rounded border-slate-300 accent-blue-600"
                    />
                  </th>
                  <th className="px-3 py-3 text-left">Name</th>
                  <th className="px-3 py-3 text-left">Email</th>
                  <th className="px-3 py-3 text-left hidden sm:table-cell">Excited about</th>
                  <th className="px-3 py-3 text-left hidden md:table-cell">Signed up</th>
                  <th className="px-3 py-3 text-left">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map((row) => (
                  <tr
                    key={row.id}
                    className={`hover:bg-slate-50 transition-colors ${selected.has(row.id) ? 'bg-blue-50/40' : ''}`}
                  >
                    <td className="px-5 py-3.5">
                      <input
                        type="checkbox"
                        checked={selected.has(row.id)}
                        onChange={() => toggleOne(row.id)}
                        className="rounded border-slate-300 accent-blue-600"
                      />
                    </td>
                    <td className="px-3 py-3.5 font-semibold text-slate-800">{row.name}</td>
                    <td className="px-3 py-3.5 text-slate-500">
                      <a href={`mailto:${row.email}`} className="hover:text-blue-600 transition-colors">
                        {row.email}
                      </a>
                    </td>
                    <td className="px-3 py-3.5 text-slate-500 hidden sm:table-cell max-w-[200px] truncate">
                      {row.interest ?? '—'}
                    </td>
                    <td className="px-3 py-3.5 text-slate-400 hidden md:table-cell whitespace-nowrap">
                      {new Date(row.created_at).toLocaleDateString('en-US', {
                        month: 'short', day: 'numeric', year: 'numeric',
                      })}
                    </td>
                    <td className="px-3 py-3.5">
                      <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${STATUS_STYLES[row.status]}`}>
                        {STATUS_LABELS[row.status]}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex flex-col items-end gap-1">
                        <div className="inline-flex gap-1">
                          {row.status !== 'approved' && (
                            <button
                              onClick={() => applyStatus('approved', [row.id])}
                              disabled={loading}
                              className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 px-2.5 py-1 rounded-lg transition disabled:opacity-40"
                            >
                              Approve
                            </button>
                          )}
                          {row.status === 'approved' && (
                            <>
                              <button
                                onClick={() => applyStatus('approved', [row.id])}
                                disabled={loading}
                                className="text-xs font-semibold text-violet-500 hover:text-violet-600 hover:bg-violet-50 px-2.5 py-1 rounded-lg transition disabled:opacity-40"
                                title="Re-seed starter content"
                              >
                                Seed
                              </button>
                              <button
                                onClick={() => openGrantPanel(row.email)}
                                disabled={loading}
                                className="text-xs font-semibold text-amber-600 hover:text-amber-700 hover:bg-amber-50 px-2.5 py-1 rounded-lg transition disabled:opacity-40"
                                title="Manually grant Clerk tier by user ID"
                              >
                                Grant Tier
                              </button>
                            </>
                          )}
                          {row.status !== 'denied' && (
                            <button
                              onClick={() => applyStatus('denied', [row.id])}
                              disabled={loading}
                              className="text-xs font-semibold text-red-500 hover:text-red-600 hover:bg-red-50 px-2.5 py-1 rounded-lg transition disabled:opacity-40"
                            >
                              Deny
                            </button>
                          )}
                          <button
                            onClick={() => resendEmail([row.id])}
                            disabled={loading}
                            className="text-xs font-semibold text-blue-500 hover:text-blue-600 hover:bg-blue-50 px-2.5 py-1 rounded-lg transition disabled:opacity-40"
                            title="Resend intro email"
                          >
                            ✉
                          </button>
                          <button
                            onClick={() => sendMigrationEmail([row.id])}
                            disabled={loading}
                            className="text-xs font-semibold text-violet-500 hover:text-violet-600 hover:bg-violet-50 px-2.5 py-1 rounded-lg transition disabled:opacity-40"
                            title="Send migration email"
                          >
                            ✉ Migrate
                          </button>
                        </div>
                        {grantingEmail === row.email && (
                          <div className="flex flex-col items-end gap-1.5 mt-1">
                            {lookupLoading && (
                              <p className="text-xs text-slate-400">Looking up Clerk account…</p>
                            )}
                            {!lookupLoading && lookupResult && (
                              <p className={`text-xs ${lookupResult.found ? 'text-emerald-600' : 'text-slate-500'}`}>
                                {lookupResult.found
                                  ? `Found Clerk account${lookupResult.email && lookupResult.email !== row.email ? ` (${lookupResult.email})` : ''}${lookupResult.tier === 'beta' ? ' — already beta' : ''}`
                                  : "No Clerk account yet — tier auto-granted when they sign up. Only enter an ID below if they used a different email."}
                              </p>
                            )}
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={clerkIdInput}
                                onChange={(e) => setClerkIdInput(e.target.value)}
                                placeholder="Clerk user ID (user_…)"
                                className="text-xs border border-amber-300 rounded-lg px-2.5 py-1 w-52 focus:outline-none focus:ring-2 focus:ring-amber-200"
                              />
                              <button
                                onClick={() => grantTierById(row.email)}
                                disabled={grantLoading || !clerkIdInput.trim()}
                                className="text-xs font-bold bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white px-3 py-1 rounded-lg transition"
                              >
                                {grantLoading ? '…' : 'Grant'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* Footer count */}
          {filtered.length > 0 && (
            <div className="px-5 py-3 border-t border-slate-100 text-xs text-slate-400">
              Showing {filtered.length} of {counts[filter === 'all' ? 'all' : filter]} {filter !== 'all' ? filter : ''} signup{filtered.length !== 1 ? 's' : ''}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
