'use client'

import { useState, FormEvent } from 'react'

const INTEREST_OPTIONS = [
  'The modular bits system',
  'The real-time 3D editor',
  'AI-powered 3D generation',
  'The creator marketplace',
  'All of it — I want everything',
]

type FormState = 'idle' | 'loading' | 'success' | 'error'

export default function BetaSignupForm() {
  const [state, setState] = useState<FormState>('idle')
  const [errorMsg, setErrorMsg] = useState('')

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setState('loading')
    setErrorMsg('')

    const fd = new FormData(e.currentTarget)
    const body = {
      name:     fd.get('name')     as string,
      email:    fd.get('email')    as string,
      interest: fd.get('interest') as string,
    }

    try {
      const res = await fetch('/api/beta-signups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Something went wrong')
      setState('success')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong')
      setState('error')
    }
  }

  if (state === 'success') {
    return (
      <div className="bg-green-50 border border-green-200 rounded-2xl p-10 text-center">
        <p className="text-4xl mb-4">🎉</p>
        <h3 className="text-xl font-black text-slate-900 mb-2">You&apos;re on the list!</h3>
        <p className="text-slate-500 text-sm max-w-xs mx-auto">
          We&apos;ll email you as soon as your beta access is ready. In the meantime,
          feel free to{' '}
          <a href="/" className="text-blue-600 hover:underline font-medium">
            poke around the editor
          </a>
          .
        </p>
      </div>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 space-y-5"
    >
      {/* Name + Email row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="beta-name" className="text-sm font-semibold text-slate-700">
            Name <span className="text-red-400">*</span>
          </label>
          <input
            id="beta-name"
            name="name"
            type="text"
            required
            placeholder="Ada Lovelace"
            className="border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-900 placeholder-slate-400 bg-slate-50 focus:bg-white focus:border-blue-400 focus:ring-2 focus:ring-blue-100 focus:outline-none transition"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="beta-email" className="text-sm font-semibold text-slate-700">
            Email <span className="text-red-400">*</span>
          </label>
          <input
            id="beta-email"
            name="email"
            type="email"
            required
            placeholder="ada@example.com"
            className="border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-900 placeholder-slate-400 bg-slate-50 focus:bg-white focus:border-blue-400 focus:ring-2 focus:ring-blue-100 focus:outline-none transition"
          />
        </div>
      </div>

      {/* Interest */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="beta-interest" className="text-sm font-semibold text-slate-700">
          What excites you most?
        </label>
        <div className="relative">
          <select
            id="beta-interest"
            name="interest"
            defaultValue=""
            className="w-full appearance-none border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-900 bg-slate-50 focus:bg-white focus:border-blue-400 focus:ring-2 focus:ring-blue-100 focus:outline-none transition pr-10"
          >
            <option value="" disabled>Choose one…</option>
            {INTEREST_OPTIONS.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
          <svg
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
            fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </div>

      {/* Error */}
      {state === 'error' && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {errorMsg}
        </p>
      )}

      {/* Submit */}
      <button
        type="submit"
        disabled={state === 'loading'}
        className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold py-3.5 rounded-xl transition-all active:scale-[0.98] text-sm shadow-md shadow-blue-200 blue-glow-btn"
      >
        {state === 'loading' ? 'Submitting…' : 'Request Beta Access →'}
      </button>
    </form>
  )
}
