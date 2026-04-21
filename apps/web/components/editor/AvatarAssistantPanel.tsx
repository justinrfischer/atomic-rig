'use client'

import { useState } from 'react'
import { useAvatarAssistant } from '@/lib/hooks/useAvatarAssistant'
import { useSubscription } from '@/lib/hooks/useSubscription'
import type { AssistantResult } from '@/lib/ai/types'

interface AvatarAssistantPanelProps {
  /** Called with the result when the assistant responds; parent applies actions to the store */
  onResult: (result: AssistantResult) => void
  /** Current placed bits for bulk change mode — pass from avatar store */
  currentAvatarBits?: Array<{ instanceId: string; bitId: string; bitName: string; boneName: string; material?: string }>
}

export function AvatarAssistantPanel({ onResult, currentAvatarBits = [] }: AvatarAssistantPanelProps) {
  const [prompt, setPrompt] = useState('')
  const [mode, setMode] = useState<'build' | 'bulk_change'>('build')
  const { status, error, buildAvatar, bulkChange } = useAvatarAssistant()
  const { atLeast, isLoaded } = useSubscription()

  const isProPlus = atLeast('pro')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!prompt.trim() || status === 'loading') return

    const result =
      mode === 'build'
        ? await buildAvatar(prompt.trim())
        : await bulkChange(prompt.trim(), currentAvatarBits)

    if (result) {
      onResult(result)
      setPrompt('')
    }
  }

  if (!isLoaded) return null

  if (!isProPlus) {
    return (
      <div className="p-4 text-sm text-slate-500">
        <p className="mb-2 font-medium text-slate-700">AI Assistant</p>
        <p>
          The AI assistant requires a{' '}
          <a href="/upgrade" className="underline text-blue-600 hover:text-blue-800">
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
          className="py-2 px-4 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {status === 'loading' ? 'Thinking…' : mode === 'build' ? 'Build Avatar' : 'Apply Changes'}
        </button>
      </form>

      {/* Error display */}
      {error && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </div>
  )
}
