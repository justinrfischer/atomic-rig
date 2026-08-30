'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useUser, useClerk } from '@clerk/nextjs'

type ClaimState = 'idle' | 'loading' | 'already_claimed' | 'success' | 'error'

interface WelcomeClaimProps {
  initialAlreadyClaimed: boolean
}

export default function WelcomeClaim({ initialAlreadyClaimed }: WelcomeClaimProps) {
  const router = useRouter()
  const { isSignedIn, isLoaded } = useUser()
  const { openSignIn } = useClerk()
  const [claimState, setClaimState] = useState<ClaimState>(
    initialAlreadyClaimed ? 'already_claimed' : 'idle'
  )
  const [error, setError] = useState<string | null>(null)

  // globals.css sets overflow: hidden on body (needed by the editor).
  // Override it while this page is mounted so the welcome page can scroll normally.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'auto'
    return () => { document.body.style.overflow = prev }
  }, [])

  async function handleClaim() {
    if (!isLoaded) return

    if (!isSignedIn) {
      openSignIn({ redirectUrl: '/welcome' })
      return
    }

    setClaimState('loading')
    setError(null)

    try {
      const res = await fetch('/api/onboarding/claim', { method: 'POST' })

      if (res.status === 409) {
        setClaimState('already_claimed')
        return
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Something went wrong')
      }

      // Set tour pending flag — OnboardingTour picks this up on editor load
      localStorage.setItem('atomicrig_tour_pending', '1')
      setClaimState('success')

      // Brief celebration moment, then redirect to the editor
      setTimeout(() => {
        router.push('/')
      }, 1800)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setClaimState('error')
    }
  }

  if (claimState === 'already_claimed') {
    return (
      <div className="text-center">
        <p className="text-2xl mb-2">✅</p>
        <p className="text-slate-800 font-semibold mb-1">Already claimed!</p>
        <p className="text-slate-500 text-sm mb-5">
          Your Pro trial and credits are waiting in the editor.
        </p>
        <a
          href="/"
          className="inline-block px-6 py-3 rounded-2xl text-sm font-bold text-white transition-all"
          style={{ background: 'linear-gradient(135deg, #3b82f6 0%, #6366f1 100%)' }}
        >
          Head to the editor →
        </a>
      </div>
    )
  }

  if (claimState === 'success') {
    return (
      <div className="text-center">
        <p className="text-4xl mb-3 animate-bounce">🚀</p>
        <p className="text-slate-800 font-bold text-lg mb-1">You&apos;re all set!</p>
        <p className="text-slate-500 text-sm">Redirecting to the workshop…</p>
      </div>
    )
  }

  return (
    <div className="text-center">
      <button
        onClick={handleClaim}
        disabled={claimState === 'loading' || !isLoaded}
        className="w-full px-6 py-4 rounded-2xl text-base font-bold text-white transition-all disabled:opacity-60 disabled:cursor-not-allowed hover:scale-[1.02] active:scale-[0.98]"
        style={{ background: 'linear-gradient(135deg, #3b82f6 0%, #6366f1 100%)' }}
      >
        {claimState === 'loading'
          ? '⚙️ Spinning up the gears…'
          : isSignedIn
          ? 'Claim my free stuff →'
          : 'Sign in to claim →'}
      </button>
      {!isSignedIn && isLoaded && (
        <p className="text-slate-500 text-xs mt-3">
          Free account required — no credit card, ever.
        </p>
      )}
      {claimState === 'error' && error && (
        <p className="text-red-500 text-sm mt-3">{error}</p>
      )}
    </div>
  )
}
