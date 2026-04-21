'use client'

import { useState } from 'react'
import { useUser } from '@clerk/nextjs'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Suspense } from 'react'

const PLANS = [
  {
    id: 'pro',
    name: 'Pro',
    price: 10,
    description: 'Unlimited personal-use exports, AI assistant, and 5 generation credits per month.',
    features: [
      'Unlimited avatar saves',
      'GLB download at 2048px (personal use)',
      '5 AI generation credits / month',
      'AI assistant — build from prompt, bulk changes',
      'Early access to new platform bits',
    ],
    highlight: true,
    cta: 'Subscribe to Pro',
    comingSoon: false,
  },
  {
    id: 'dev',
    name: 'Dev',
    price: 25,
    description: 'Commercial use, Roblox R15 export, and Send to Roblox — for developers and monetising creators.',
    features: [
      'Everything in Pro',
      'Commercial use on all downloads and purchases',
      'GLB export at 4096px',
      'Roblox R15 FBX export',
      '"Send to Roblox" — 10 pushes/month',
      '15 AI generation credits / month',
    ],
    highlight: false,
    cta: 'Subscribe to Dev',
    comingSoon: true,
  },
]

function UpgradeContent() {
  const { user, isLoaded } = useUser()
  const searchParams = useSearchParams()
  const subscribedPlan = searchParams.get('subscribed')
  const cancelled = searchParams.get('cancelled')

  const currentTier = (user?.publicMetadata?.tier as string | undefined) ?? 'free'

  const [loading, setLoading] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleSubscribe(planId: string) {
    if (!user) {
      setError('You must be signed in to subscribe.')
      return
    }
    setLoading(planId)
    setError(null)
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId }),
      })
      const data = await res.json()
      if (!data.success || !data.checkoutUrl) {
        throw new Error(data.error || 'Failed to start checkout')
      }
      window.location.href = data.checkoutUrl
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setLoading(null)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex flex-col">
      {/* Nav */}
      <header className="px-6 py-4 flex items-center justify-between border-b border-slate-200/60 bg-white/70 backdrop-blur-sm">
        <Link href="/" className="text-lg font-bold text-slate-800 hover:text-blue-600 transition-colors">
          ← Atomic Rig
        </Link>
        {isLoaded && user && (
          <span className="text-sm text-slate-500">
            Signed in as <span className="font-medium text-slate-700">{user.primaryEmailAddress?.emailAddress}</span>
          </span>
        )}
      </header>

      <main className="flex-1 flex flex-col items-center px-4 py-16">
        {/* Success banner */}
        {subscribedPlan && (
          <div className="mb-8 w-full max-w-2xl bg-green-50 border border-green-200 rounded-2xl px-6 py-4 text-green-800 text-center">
            <p className="font-semibold text-lg">You&apos;re subscribed to {subscribedPlan === 'dev' ? 'Dev' : subscribedPlan === 'studio' ? 'Studio' : 'Pro'}!</p>
            <p className="text-sm mt-1 text-green-700">Your plan is now active. Refresh the editor to see your new tier badge.</p>
          </div>
        )}
        {cancelled && (
          <div className="mb-8 w-full max-w-2xl bg-amber-50 border border-amber-200 rounded-2xl px-6 py-4 text-amber-800 text-center">
            <p className="text-sm">Checkout cancelled — no charge was made.</p>
          </div>
        )}

        {/* Heading */}
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-slate-900 mb-3">Upgrade Atomic Rig</h1>
          <p className="text-slate-500 text-lg max-w-xl">
            Save for free. Export when you&apos;re ready.
          </p>
        </div>

        {/* Plan cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 w-full max-w-6xl">
          {/* Free tier reference */}
          <div className="rounded-2xl border border-slate-200 bg-white/80 p-6 flex flex-col">
            <div className="mb-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Current</span>
              <h2 className="text-2xl font-bold text-slate-800 mt-1">Free</h2>
              <p className="text-3xl font-bold text-slate-900 mt-2">$0 <span className="text-base font-normal text-slate-400">/ month</span></p>
            </div>
            <ul className="space-y-2 flex-1 mb-6">
              {['Unlimited avatar saves inside Atomic Rig', '512px texture export (preview quality)', 'Browse and purchase marketplace bits'].map(f => (
                <li key={f} className="flex items-start gap-2 text-sm text-slate-600">
                  <svg className="w-4 h-4 mt-0.5 text-slate-300 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  {f}
                </li>
              ))}
            </ul>
            <div className="text-sm text-center text-slate-400 py-2 border border-slate-200 rounded-xl">
              {currentTier === 'free' ? 'Your current plan' : 'Included in all plans'}
            </div>
          </div>

          {/* One-time download */}
          <div className="rounded-2xl border border-slate-200 bg-white/80 p-6 flex flex-col">
            <div className="mb-4">
              <h2 className="text-2xl font-bold text-slate-800">One-Time Export</h2>
              <p className="text-3xl font-bold text-slate-900 mt-2">
                $5 <span className="text-base font-normal text-slate-400">per export</span>
              </p>
              <p className="text-sm text-slate-500 mt-2">Single 2048px GLB, personal use. No subscription needed.</p>
            </div>
            <ul className="space-y-2 flex-1 mb-6">
              {['Single 2048px GLB export', 'Personal use license', 'No subscription required'].map(f => (
                <li key={f} className="flex items-start gap-2 text-sm text-slate-600">
                  <svg className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  {f}
                </li>
              ))}
            </ul>
            <a
              href="/editor"
              className="w-full py-2.5 rounded-xl text-sm font-semibold text-center transition-all border border-slate-300 hover:border-slate-400 text-slate-700 hover:text-slate-900"
            >
              Export from editor →
            </a>
          </div>

          {PLANS.map(plan => {
            const isCurrentPlan = currentTier === plan.id
            return (
              <div
                key={plan.id}
                className="rounded-2xl border border-blue-300 bg-gradient-to-br from-blue-50 to-indigo-50 ring-2 ring-blue-200 p-6 flex flex-col"
              >
                <div className="mb-4">
                  <h2 className="text-2xl font-bold text-blue-900">
                    {plan.name}
                  </h2>
                  <p className="text-3xl font-bold text-slate-900 mt-2">
                    ${plan.price} <span className="text-base font-normal text-slate-400">/ month</span>
                  </p>
                  <p className="text-sm text-slate-500 mt-2 leading-relaxed">{plan.description}</p>
                </div>
                <ul className="space-y-2 flex-1 mb-6">
                  {plan.features.map(f => (
                    <li key={f} className="flex items-start gap-2 text-sm text-slate-700">
                      <svg className="w-4 h-4 mt-0.5 shrink-0 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      {f}
                    </li>
                  ))}
                </ul>
                {plan.comingSoon ? (
                  <div className="text-sm text-center py-2 border border-slate-200 text-slate-400 rounded-xl">
                    Coming soon
                  </div>
                ) : isCurrentPlan ? (
                  <div className="text-sm text-center py-2 border border-blue-200 text-blue-600 rounded-xl font-medium">
                    ✓ Your current plan
                  </div>
                ) : (
                  <button
                    onClick={() => handleSubscribe(plan.id)}
                    disabled={loading === plan.id || !isLoaded}
                    className="w-full py-2.5 rounded-xl text-sm font-semibold transition-all disabled:opacity-50 bg-blue-600 hover:bg-blue-700 text-white"
                  >
                    {loading === plan.id ? 'Redirecting…' : plan.cta}
                  </button>
                )}
              </div>
            )
          })}
        </div>

        {error && (
          <p className="mt-6 text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-2">
            {error}
          </p>
        )}

        <p className="mt-10 text-xs text-slate-400 text-center max-w-sm">
          Billed monthly. Cancel anytime from your Stripe billing portal. Payments processed securely by Stripe.
        </p>
      </main>
    </div>
  )
}

export default function UpgradePage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-slate-50"><p className="text-slate-500">Loading…</p></div>}>
      <UpgradeContent />
    </Suspense>
  )
}
