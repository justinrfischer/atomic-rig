'use client'

import { useState, useCallback } from 'react'
import Link from 'next/link'
import { ExternalLink, AlertTriangle, Bug, Info, Zap } from 'lucide-react'
import type { SentryData, SentryIssue, SentryLevel, SentryPeriod } from '@/lib/sentryClient'

type SortKey = 'count' | 'lastSeen'

// ─── Level badge ──────────────────────────────────────────────────────────────

const LEVEL_STYLES: Record<SentryLevel, string> = {
  fatal: 'bg-red-100 text-red-700 border border-red-200',
  error: 'bg-orange-100 text-orange-700 border border-orange-200',
  warning: 'bg-amber-100 text-amber-700 border border-amber-200',
  info: 'bg-blue-100 text-blue-700 border border-blue-200',
}

const LEVEL_ICONS: Record<SentryLevel, React.ReactNode> = {
  fatal: <Zap size={11} />,
  error: <Bug size={11} />,
  warning: <AlertTriangle size={11} />,
  info: <Info size={11} />,
}

function LevelBadge({ level }: { level: SentryLevel }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${LEVEL_STYLES[level]}`}>
      {LEVEL_ICONS[level]}
      {level}
    </span>
  )
}

// ─── Stat card ────────────────────────────────────────────────────────────────

function StatCard({ label, value, accent }: { label: string; value: number; accent?: string }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5">
      <p className="text-slate-500 text-sm font-medium">{label}</p>
      <p className={`text-3xl font-black mt-1 ${accent ?? 'text-slate-900'}`}>
        {value.toLocaleString()}
      </p>
    </div>
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function ErrorsClient({
  initialData,
  sentryOrg,
  sentryProject,
}: {
  initialData: SentryData | null
  sentryOrg: string | null
  sentryProject: string | null
}) {
  const [data, setData] = useState<SentryData | null>(initialData)
  const [period, setPeriod] = useState<SentryPeriod>('24h')
  const [sortKey, setSortKey] = useState<SortKey>('count')
  const [loading, setLoading] = useState(false)
  const [fetchError, setFetchError] = useState<string | null>(null)

  const changePeriod = useCallback(async (p: SentryPeriod) => {
    if (p === period) return
    setPeriod(p)
    setLoading(true)
    setFetchError(null)
    try {
      const res = await fetch(`/api/admin/sentry?period=${p}`)
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error ?? `HTTP ${res.status}`)
      }
      setData(await res.json())
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Failed to load')
    } finally {
      setLoading(false)
    }
  }, [period])

  const btnBase = 'px-3 py-1 rounded-lg text-sm font-semibold transition-colors'
  const active = 'bg-slate-900 text-white'
  const inactive = 'bg-white text-slate-600 border border-slate-200 hover:border-slate-400'

  const sortedIssues: SentryIssue[] = data
    ? [...data.issues].sort((a, b) =>
        sortKey === 'count'
          ? b.count - a.count
          : new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime()
      )
    : []

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-sm border-b border-slate-200/60 flex items-center justify-between px-6 h-14">
        <Link href="/admin" className="text-slate-800 font-bold text-base hover:text-blue-600 transition-colors">
          ← Admin
        </Link>
        <div className="flex gap-2">
          {(['24h', '7d', '30d'] as SentryPeriod[]).map((p) => (
            <button
              key={p}
              className={`${btnBase} ${period === p ? active : inactive}`}
              onClick={() => changePeriod(p)}
              disabled={loading}
            >
              {p}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-10">
        <div className="mb-8">
          <h1 className="text-4xl font-black text-slate-900 mb-2">Error Logs</h1>
          <p className="text-slate-500">
            Sentry issues — {period} window.{' '}
            <a
              href={
                sentryOrg && sentryProject
                  ? `https://${sentryOrg}.sentry.io/issues/?project=${encodeURIComponent(sentryProject)}&statsPeriod=${period}`
                  : 'https://sentry.io'
              }
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline inline-flex items-center gap-1"
            >
              Open in Sentry <ExternalLink size={12} />
            </a>
          </p>
        </div>

        {/* Not configured */}
        {!data && !loading && !fetchError && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-amber-800">
            <p className="font-bold mb-1">Sentry not configured</p>
            <p className="text-sm">Add SENTRY_AUTH_TOKEN, SENTRY_ORG, and SENTRY_PROJECT to your environment variables.</p>
          </div>
        )}

        {/* Fetch error */}
        {fetchError && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-red-700 text-sm mb-6">
            {fetchError}
          </div>
        )}

        {loading && (
          <div className="text-slate-400 text-sm py-12 text-center">Loading…</div>
        )}

        {data && !loading && (
          <>
            {/* Stats row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
              <StatCard label="Total Events" value={data.stats.total} />
              <StatCard label="Unique Issues" value={data.stats.uniqueIssues} />
              <StatCard label="Users Affected" value={data.stats.totalUsers} />
              <StatCard label="Fatal Events" value={data.stats.fatal} accent={data.stats.fatal > 0 ? 'text-red-600' : undefined} />
            </div>

            {/* Level breakdown */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-6 flex flex-wrap gap-4">
              {(['fatal', 'error', 'warning', 'info'] as SentryLevel[]).map((lvl) => (
                <div key={lvl} className="flex items-center gap-2">
                  <LevelBadge level={lvl} />
                  <span className="font-bold text-slate-900 text-sm">
                    {data.stats[lvl].toLocaleString()}
                  </span>
                  <span className="text-slate-400 text-xs">events</span>
                </div>
              ))}
            </div>

            {/* Issues table */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              {/* Table controls */}
              <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100">
                <span className="text-sm font-semibold text-slate-700">
                  {data.issues.length} issues
                </span>
                <div className="flex gap-2 text-xs">
                  <span className="text-slate-400">Sort:</span>
                  <button
                    className={`font-semibold ${sortKey === 'count' ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'}`}
                    onClick={() => setSortKey('count')}
                  >
                    Events
                  </button>
                  <span className="text-slate-200">|</span>
                  <button
                    className={`font-semibold ${sortKey === 'lastSeen' ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'}`}
                    onClick={() => setSortKey('lastSeen')}
                  >
                    Last seen
                  </button>
                </div>
              </div>

              {sortedIssues.length === 0 ? (
                <div className="text-slate-400 text-sm text-center py-12">
                  No unresolved issues in this window.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {sortedIssues.map((issue) => (
                    <a
                      key={issue.id}
                      href={issue.permalink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start gap-4 px-5 py-4 hover:bg-slate-50 transition-colors group"
                    >
                      {/* Level */}
                      <div className="pt-0.5 shrink-0">
                        <LevelBadge level={issue.level} />
                      </div>

                      {/* Title + culprit */}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate group-hover:text-blue-600 transition-colors">
                          {issue.title}
                        </p>
                        {issue.culprit && (
                          <p className="text-xs text-slate-400 truncate mt-0.5">{issue.culprit}</p>
                        )}
                      </div>

                      {/* Stats */}
                      <div className="shrink-0 text-right hidden sm:block">
                        <p className="text-sm font-bold text-slate-900">{issue.count.toLocaleString()}</p>
                        <p className="text-xs text-slate-400">events</p>
                      </div>
                      <div className="shrink-0 text-right hidden sm:block">
                        <p className="text-sm font-bold text-slate-900">{issue.userCount}</p>
                        <p className="text-xs text-slate-400">users</p>
                      </div>
                      <div className="shrink-0 text-right hidden md:block">
                        <p className="text-sm text-slate-500">{relativeTime(issue.lastSeen)}</p>
                        <p className="text-xs text-slate-400">last seen</p>
                      </div>
                      <ExternalLink size={14} className="shrink-0 mt-1 text-slate-300 group-hover:text-blue-400 transition-colors" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  )
}
