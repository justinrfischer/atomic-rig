'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

interface FormState {
  displayName: string
  bio: string
  termsAccepted: boolean
}

type Step = 'profile' | 'stripe' | 'done'

export default function CreatorOnboardPage() {
  const router = useRouter()
  const [step, setStep] = useState<Step>('profile')
  const [form, setForm] = useState<FormState>({ displayName: '', bio: '', termsAccepted: false })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const res = await fetch('/api/marketplace/creator/onboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error ?? 'Something went wrong. Please try again.')
        return
      }

      if (data.alreadyOnboarded) {
        router.push('/creator/dashboard')
        return
      }

      if (data.onboardingUrl) {
        // Redirect to Stripe Connect onboarding
        window.location.href = data.onboardingUrl
        return
      }

      // No Stripe URL means Stripe Connect isn't configured yet — go to dashboard
      setStep('done')
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-lg">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-blue-600 flex items-center justify-center mx-auto mb-4">
            <svg className="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Become a Creator</h1>
          <p className="text-slate-500 mt-1.5 text-sm">
            Sell your avatar parts on Atomic Rig. You keep 70% of every sale — paid out at the end of each month.
          </p>
        </div>

        {step === 'profile' && (
          <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            {/* Step indicator */}
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center font-medium text-[10px]">1</span>
              <span className="font-medium text-slate-700">Creator Profile</span>
              <span className="flex-1 h-px bg-slate-100" />
              <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center font-medium text-[10px]">2</span>
              <span>Payout Setup</span>
            </div>

            {/* Display name */}
            <div className="space-y-1.5">
              <label htmlFor="displayName" className="text-sm font-medium text-slate-700">
                Creator name <span className="text-red-500">*</span>
              </label>
              <input
                id="displayName"
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={form.displayName}
                onChange={e => setForm(f => ({ ...f, displayName: e.target.value }))}
                placeholder="Your public creator name"
                className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            {/* Bio */}
            <div className="space-y-1.5">
              <label htmlFor="bio" className="text-sm font-medium text-slate-700">
                Bio <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <textarea
                id="bio"
                rows={3}
                maxLength={300}
                value={form.bio}
                onChange={e => setForm(f => ({ ...f, bio: e.target.value }))}
                placeholder="Tell buyers a little about yourself…"
                className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
              />
              <p className="text-xs text-slate-400 text-right">{form.bio.length}/300</p>
            </div>

            {/* Terms */}
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={form.termsAccepted}
                onChange={e => setForm(f => ({ ...f, termsAccepted: e.target.checked }))}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm text-slate-600 leading-relaxed">
                I agree to the{' '}
                <Link href="/docs/creator-terms" target="_blank" className="text-blue-600 hover:underline">
                  Creator Terms of Service
                </Link>
                . I understand Atomic Rig takes a 30% platform fee and I am responsible for the
                content I upload.
              </span>
            </label>

            {/* What happens next */}
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-sm text-blue-700 space-y-1.5">
              <p className="font-medium">What happens next</p>
              <ul className="space-y-1 text-xs text-blue-600 list-disc list-inside">
                <li>You&apos;ll be taken to Stripe to set up your payout account</li>
                <li>Once Stripe is complete, you can publish listings immediately</li>
                <li>Payouts are issued automatically after each sale</li>
              </ul>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <button
              type="submit"
              disabled={loading || !form.termsAccepted}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl transition-colors"
            >
              {loading ? 'Saving…' : 'Continue to Payout Setup →'}
            </button>

            <p className="text-center text-xs text-slate-400">
              Already a creator?{' '}
              <Link href="/creator/dashboard" className="text-blue-600 hover:underline">
                Go to dashboard
              </Link>
            </p>
          </form>
        )}

        {step === 'done' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-100 flex items-center justify-center mx-auto">
              <svg className="w-7 h-7 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-lg font-bold text-slate-900">You&apos;re a creator!</h2>
            <p className="text-sm text-slate-500">Your profile has been saved. Head to your dashboard to publish your first listing.</p>
            <Link
              href="/creator/dashboard"
              className="inline-block bg-blue-600 hover:bg-blue-700 text-white font-semibold px-6 py-2.5 rounded-xl transition-colors text-sm"
            >
              Go to Creator Dashboard
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
