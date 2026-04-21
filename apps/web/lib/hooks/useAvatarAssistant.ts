'use client'

import { useState, useCallback } from 'react'
import type { AssistantRequest, AssistantResult, PlacedBitContext } from '@/lib/ai/types'

export type AssistantStatus = 'idle' | 'loading' | 'error'

export interface UseAvatarAssistantReturn {
  status: AssistantStatus
  error: string | null
  buildAvatar: (prompt: string) => Promise<AssistantResult | null>
  bulkChange: (prompt: string, currentAvatar: PlacedBitContext[]) => Promise<AssistantResult | null>
}

export function useAvatarAssistant(): UseAvatarAssistantReturn {
  const [status, setStatus] = useState<AssistantStatus>('idle')
  const [error, setError] = useState<string | null>(null)

  const callAssistant = useCallback(
    async (request: AssistantRequest): Promise<AssistantResult | null> => {
      setStatus('loading')
      setError(null)
      try {
        const res = await fetch('/api/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
        })
        const data = await res.json()
        if (!data.success) {
          setError(data.error ?? 'Assistant error')
          setStatus('error')
          return null
        }
        setStatus('idle')
        return data.result as AssistantResult
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error'
        setError(msg)
        setStatus('error')
        return null
      }
    },
    []
  )

  const buildAvatar = useCallback(
    (prompt: string) => callAssistant({ mode: 'build', prompt }),
    [callAssistant]
  )

  const bulkChange = useCallback(
    (prompt: string, currentAvatar: PlacedBitContext[]) =>
      callAssistant({ mode: 'bulk_change', prompt, currentAvatar }),
    [callAssistant]
  )

  return { status, error, buildAvatar, bulkChange }
}
