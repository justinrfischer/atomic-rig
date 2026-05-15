'use client'

import { useState } from 'react'
import { useUser } from '@clerk/nextjs'
import Link from 'next/link'

const TIERS = ['free', 'beta', 'pro', 'dev', 'studio'] as const
type Tier = typeof TIERS[number]

const TIER_COLORS: Record<Tier, string> = {
  free:    'bg-slate-100 text-slate-600 ring-slate-200',
  beta:    'bg-amber-100 text-amber-700 ring-amber-300',
  pro:     'bg-blue-100 text-blue-700 ring-blue-300',
  dev:     'bg-violet-100 text-violet-700 ring-violet-300',
  studio:  'bg-emerald-100 text-emerald-700 ring-emerald-300',
}

export default function TierSwitcherPage() {
  const { user, isLoaded } = useUser()
  const currentTier = (user?.publicMetadata?.tier as Tier | undefined) ?? 'free'
  const [loading, setLoading] = useState<Tier | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lastSet, setLastSet] = useState<Tier | null>(null)

  async function switchTier(tier: Tier) {
    setLoading(tier)
    setError(null)
    try {
      const res = await fetch('/api/admin/set-tier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Request failed')
      await user?.reload()
      setLastSet(tier)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setLoading(null)
    }
  }

  if (!isLoaded) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex items-center justify-center">
        <p className="text-slate-400">Loading…</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-sm border-b border-slate-200/60 flex items-center justify-between px-6 h-14">
        <Link href="/admin" className="text-slate-800 font-bold text-base hover:text-blue-600 transition-colors">
          ← Admin
        </Link>
        <span className="text-xs font-semibold uppercase tracking-widest text-slate-400 bg-slate-100 px-3 py-1 rounded-full">
          Dev only
        </span>
      </header>

      <main className="max-w-lg mx-auto px-4 py-14 space-y-8">
        <div>
          <h1 className="text-3xl font-black text-slate-900 mb-1">Tier Switcher</h1>
          <p className="text-slate-500 text-sm">Changes Clerk publicMetadata directly — no Stripe needed. Dev only.</p>
        </div>

        {/* Current tier */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-3">Current tier</p>
          <div className="flex items-center gap-3">
            <span className={`text-sm font-bold px-3 py-1 rounded-full ring-1 ${TIER_COLORS[currentTier]}`}>
              {currentTier}
            </span>
            <span className="text-xs text-slate-400">{user?.primaryEmailAddress?.emailAddress}</span>
          </div>
          {lastSet && (
            <p className="mt-3 text-xs text-emerald-600 font-medium">
              ✓ Switched to <strong>{lastSet}</strong> — Clerk reloaded
            </p>
          )}
        </div>

        {/* Tier buttons */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-4">Switch to</p>
          {TIERS.map((tier) => {
            const isCurrent = tier === currentTier
            const isLoading = loading === tier
            return (
              <button
                key={tier}
                onClick={() => switchTier(tier)}
                disabled={isCurrent || isLoading || loading !== null}
                className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border transition-all font-medium text-sm
                  ${isCurrent
                    ? 'border-slate-200 bg-slate-50 text-slate-400 cursor-default'
                    : 'border-slate-200 hover:border-blue-300 hover:bg-blue-50 text-slate-700 hover:text-blue-700 cursor-pointer'
                  }
                  disabled:opacity-60
                `}
              >
                <span className="flex items-center gap-3">
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full ring-1 ${TIER_COLORS[tier]}`}>
                    {tier}
                  </span>
                  {isCurrent && <span className="text-xs text-slate-400">← current</span>}
                </span>
                {isLoading ? (
                  <span className="text-xs text-slate-400">Setting…</span>
                ) : !isCurrent ? (
                  <span className="text-xs text-blue-500">Switch →</span>
                ) : null}
              </button>
            )
          })}
        </div>

        {error && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3">
            {error}
          </p>
        )}

        <p className="text-xs text-slate-400 text-center">
          This page returns 403 in production (NODE_ENV !== &apos;development&apos;).
        </p>
      </main>
    </div>
  )
}
