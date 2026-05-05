'use client'

import { useState } from 'react'
import { useUser } from '@clerk/nextjs'
import Link from 'next/link'
import { Crown, Check, ExternalLink, Download, ShoppingBag, Save, Sparkles } from 'lucide-react'

const PRO_FEATURES = [
  { Icon: Save,        label: 'Unlimited avatar saves' },
  { Icon: Download,    label: 'VRChat GLB export (PC + Quest)' },
  { Icon: ShoppingBag, label: 'Full marketplace access' },
  { Icon: Check,       label: 'Commercial use on purchased items' },
  { Icon: Sparkles,    label: '5 free generation credits / month' },
]

export default function UpgradePanel() {
  const { user, isLoaded, isSignedIn } = useUser()
  const tier = (user?.publicMetadata?.tier as string | undefined) ?? 'free'
  const isPro = tier === 'pro' || tier === 'dev'

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubscribe() {
    if (!isSignedIn) {
      setError('Sign in to subscribe.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: 'pro' }),
      })
      const data = await res.json()
      if (!data.success || !data.checkoutUrl) {
        throw new Error(data.error || 'Failed to start checkout')
      }
      window.open(data.checkoutUrl, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      <div className="px-5 py-4 space-y-4">

        {/* Current plan badge */}
        {isLoaded && (
          <div className={`flex items-center gap-3 rounded-2xl px-4 py-3 border ${
            isPro
              ? 'bg-blue-50 border-blue-200'
              : 'bg-slate-50 border-slate-200'
          }`}>
            <Crown className={`w-5 h-5 shrink-0 ${isPro ? 'text-blue-500' : 'text-slate-400'}`} />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Current plan</p>
              <p className={`text-sm font-semibold mt-0.5 ${isPro ? 'text-blue-700' : 'text-slate-600'}`}>
                {isPro ? 'Pro' : 'Free'}
              </p>
            </div>
          </div>
        )}

        {isPro ? (
          /* ── Pro user — confirmation ── */
          <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-blue-600 shrink-0" />
              <p className="text-sm font-semibold text-blue-800">You&apos;re on Pro</p>
            </div>
            <ul className="space-y-2">
              {PRO_FEATURES.map(({ Icon, label }) => (
                <li key={label} className="flex items-center gap-2 text-xs text-blue-700">
                  <Icon className="w-3.5 h-3.5 shrink-0 text-blue-500" />
                  {label}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          /* ── Free user — upgrade CTA ── */
          <>
            <div className="rounded-2xl border border-blue-300 bg-gradient-to-br from-blue-50 to-indigo-50 ring-2 ring-blue-200 p-4 space-y-3">
              <div>
                <p className="text-sm font-bold text-blue-900">Atomic Rig Pro</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  $10 <span className="text-sm font-normal text-slate-400">/ month</span>
                </p>
              </div>

              <ul className="space-y-2">
                {PRO_FEATURES.map(({ Icon, label }) => (
                  <li key={label} className="flex items-center gap-2 text-xs text-slate-700">
                    <Icon className="w-3.5 h-3.5 shrink-0 text-blue-500" />
                    {label}
                  </li>
                ))}
              </ul>

              {error && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                onClick={handleSubscribe}
                disabled={loading || !isLoaded || !isSignedIn}
                className="w-full py-2.5 rounded-xl text-sm font-semibold transition-all disabled:opacity-50 bg-blue-600 hover:bg-blue-700 text-white"
              >
                {loading ? 'Redirecting…' : 'Upgrade to Pro'}
              </button>

              {!isSignedIn && isLoaded && (
                <p className="text-xs text-slate-400 text-center">
                  Sign in to subscribe
                </p>
              )}
            </div>

            {/* Feature callouts */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 space-y-1.5">
              <p className="text-xs font-bold text-amber-700 uppercase tracking-wider">What you unlock</p>
              <p className="text-xs text-amber-700">
                <span className="font-semibold">Download</span> — export your avatar as a .glb, .fbx or .usdz ready for your personal use!
              </p>
              <p className="text-xs text-amber-700">
                <span className="font-semibold">Unlimited Saves</span> — save as many avatar variations as you want.
              </p>
              <p className="text-xs text-amber-700">
                <span className="font-semibold">Marketplace</span> — purchase &amp; use premium bits in your avatars.
              </p>
            </div>
          </>
        )}

        {/* Full plan details link */}
        <Link
          href="/upgrade"
          target="_blank"
          className="flex items-center justify-center gap-1.5 text-xs text-blue-500 hover:text-blue-700 underline transition-colors py-1"
        >
          View full plan details
          <ExternalLink className="w-3 h-3" />
        </Link>

      </div>
    </div>
  )
}
