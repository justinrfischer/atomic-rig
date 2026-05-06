'use client'

import { useState, useEffect } from 'react'
import { useAvatarAssistant } from '@/lib/hooks/useAvatarAssistant'
import { useSubscription } from '@/lib/hooks/useSubscription'
import type { AssistantResult } from '@/lib/ai/types'
import type { PlacedBitContext } from '@/lib/ai/types'

const ATOMIC_LOADING_MESSAGES = [
  'Splitting atoms…',
  'Aligning isotopes…',
  'Stabilising the reactor…',
  'Calibrating the rig…',
  'Charging neutron flux…',
  'Forging mech parts…',
  'Tuning the resonance…',
  'Compiling cyber-DNA…',
]

const PHASE_LABELS: Record<string, string> = {
  building: 'Building avatar…',
  capturing: 'Capturing viewport…',
  critiquing: 'Evaluating result…',
  refining: 'Refining…',
}

interface AvatarAssistantPanelProps {
  onResult: (result: AssistantResult) => void
  currentAvatarBits?: PlacedBitContext[]
  getCurrentAvatarBits?: () => PlacedBitContext[]
}

export function AvatarAssistantPanel({
  onResult,
  currentAvatarBits = [],
  getCurrentAvatarBits,
}: AvatarAssistantPanelProps) {
  const [prompt, setPrompt] = useState('')
  const [mode, setMode] = useState<'build' | 'bulk_change'>('build')
  const [loadingPhase, setLoadingPhase] = useState(0)
  const {
    status,
    error,
    iterationStatus,
    lastCritique,
    buildAvatarWithRefinement,
    bulkChange,
  } = useAvatarAssistant()
  const { atLeast, isLoaded } = useSubscription()

  useEffect(() => {
    if (status !== 'loading') {
      setLoadingPhase(0)
      return
    }
    const id = setInterval(() => {
      setLoadingPhase((p) => (p + 1) % ATOMIC_LOADING_MESSAGES.length)
    }, 1600)
    return () => clearInterval(id)
  }, [status])

  const isProPlus = atLeast('pro')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!prompt.trim() || status === 'loading') return

    if (mode === 'build') {
      const getAvatar = getCurrentAvatarBits ?? (() => currentAvatarBits)
      await buildAvatarWithRefinement(prompt.trim(), getAvatar, onResult)
    } else {
      const result = await bulkChange(prompt.trim(), currentAvatarBits)
      if (result) onResult(result)
    }

    setPrompt('')
  }

  if (!isLoaded) return null

  if (!isProPlus) {
    return (
      <div className="p-4 text-sm text-slate-500">
        <p className="mb-2 font-medium text-slate-700">AI Assistant</p>
        <p>
          The AI assistant requires a{' '}
          <a href="/upgrade" target="_blank" rel="noopener noreferrer" className="underline text-blue-600 hover:text-blue-800">
            Pro subscription
          </a>
          .
        </p>
      </div>
    )
  }

  return (
    <div className="p-4 flex flex-col gap-3">
      <p className="text-sm font-medium text-slate-700">AI Assistant</p>

      {/* Mode toggle */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setMode('build')}
          className={`flex-1 py-1.5 px-3 text-xs rounded-lg border transition-colors ${
            mode === 'build'
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'
          }`}
        >
          Build
        </button>
        <button
          type="button"
          onClick={() => setMode('bulk_change')}
          className={`flex-1 py-1.5 px-3 text-xs rounded-lg border transition-colors ${
            mode === 'bulk_change'
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'
          }`}
        >
          Bulk Change
        </button>
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-2">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={
            mode === 'build'
              ? 'Describe the avatar you want to build…'
              : 'Describe the changes to make…'
          }
          rows={3}
          maxLength={500}
          className="w-full text-sm border border-slate-300 rounded-lg p-2 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
          disabled={status === 'loading'}
        />
        <button
          type="submit"
          disabled={!prompt.trim() || status === 'loading'}
          className="py-2 px-4 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
        >
          {status === 'loading' ? (
            <>
              <span
                className="inline-block w-3 h-3 rounded-full border-2 border-white/40 border-t-white animate-spin"
                aria-hidden
              />
              <span>{ATOMIC_LOADING_MESSAGES[loadingPhase]}</span>
            </>
          ) : mode === 'build' ? (
            'Build Avatar'
          ) : (
            'Apply Changes'
          )}
        </button>
      </form>

      {/* Main loading banner — shown only when NOT in the iteration loop */}
      {status === 'loading' && !iterationStatus && (
        <div className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 flex items-start gap-2">
          <span aria-hidden className="text-base leading-none">⚛️</span>
          <span>
            The reactor is warm.{' '}
            {mode === 'build'
              ? 'Selecting bits and assembling the rig.'
              : 'Applying material adjustments.'}{' '}
            This usually takes 5–15 seconds.
          </span>
        </div>
      )}

      {/* Iteration status strip — shown during the refinement loop */}
      {iterationStatus && (
        <div className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 flex items-center gap-2">
          <span
            className="inline-block w-2.5 h-2.5 rounded-full border-2 border-blue-400/40 border-t-blue-600 animate-spin flex-shrink-0"
            aria-hidden
          />
          <span>
            Pass {iterationStatus.pass} of {iterationStatus.maxPasses} ·{' '}
            {PHASE_LABELS[iterationStatus.phase] ?? 'Working…'}
          </span>
        </div>
      )}

      {/* Final critique note — shown after refinement completes */}
      {status === 'idle' && lastCritique && !error && (
        <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
          ✓ Refined: {lastCritique.text}
        </p>
      )}

      {/* Error display */}
      {error && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </div>
  )
}
