'use client'

import { useState, useCallback } from 'react'
import { getEditorCanvas } from '@/lib/avatarCapture'
import type { AssistantRequest, AssistantResult, PlacedBitContext } from '@/lib/ai/types'
import type {
  CritiqueRequest,
  CritiqueApiResponse,
  CritiqueApiSuccessResponse,
  IterationStatus,
  LastCritique,
} from '@/lib/ai/critiqueTypes'

export type AssistantStatus = 'idle' | 'loading' | 'error'

const MAX_PASSES = 3
const QUALITY_THRESHOLD = 0.75

function waitFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

export interface UseAvatarAssistantReturn {
  status: AssistantStatus
  error: string | null
  iterationStatus: IterationStatus | null
  lastCritique: LastCritique | null
  buildAvatarWithRefinement: (
    prompt: string,
    getCurrentAvatar: () => PlacedBitContext[],
    onResult: (result: AssistantResult) => void,
  ) => Promise<void>
  bulkChange: (prompt: string, currentAvatar: PlacedBitContext[]) => Promise<AssistantResult | null>
}

export function useAvatarAssistant(): UseAvatarAssistantReturn {
  const [status, setStatus] = useState<AssistantStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [iterationStatus, setIterationStatus] = useState<IterationStatus | null>(null)
  const [lastCritique, setLastCritique] = useState<LastCritique | null>(null)

  const callAssistantApi = useCallback(
    async (request: AssistantRequest): Promise<AssistantResult | null> => {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      })
      const data = await res.json()
      if (!data.success) {
        throw new Error(data.error ?? 'Assistant error')
      }
      return data.result as AssistantResult
    },
    [],
  )

  const callCritiqueApi = useCallback(
    async (body: CritiqueRequest): Promise<CritiqueApiSuccessResponse['result'] | null> => {
      const res = await fetch('/api/assistant/critique', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data: CritiqueApiResponse = await res.json()
      if (!data.success) {
        console.warn(`[critique] API error (${res.status}):`, data.error)
        // Return null for rate-limit / temporary errors so loop exits gracefully
        // rather than throwing (which would wipe the pass-1 result with an error state)
        return null
      }
      return data.result
    },
    [],
  )

  const buildAvatarWithRefinement = useCallback(
    async (
      prompt: string,
      getCurrentAvatar: () => PlacedBitContext[],
      onResult: (result: AssistantResult) => void,
    ) => {
      setStatus('loading')
      setError(null)
      setLastCritique(null)

      try {
        // Pass 1: build
        setIterationStatus({ pass: 1, maxPasses: MAX_PASSES, phase: 'building' })
        const firstResult = await callAssistantApi({ mode: 'build', prompt })
        if (!firstResult) {
          setStatus('error')
          setError('Build failed')
          setIterationStatus(null)
          return
        }
        onResult(firstResult)
        await waitFrame()
        await waitFrame()

        let previousScore: number | undefined

        for (let pass = 2; pass <= MAX_PASSES; pass++) {
          // Capture
          setIterationStatus({ pass, maxPasses: MAX_PASSES, phase: 'capturing' })
          await waitFrame()

          const canvas = getEditorCanvas()
          if (!canvas) {
            console.warn('[critique] Canvas not available for capture — stopping refinement loop')
            break
          }

          const imageBase64 = canvas.toDataURL('image/jpeg', 0.85)

          // Critique
          setIterationStatus({ pass, maxPasses: MAX_PASSES, phase: 'critiquing' })
          const critique = await callCritiqueApi({
            prompt,
            imageBase64,
            currentAvatar: getCurrentAvatar(),
            previousScore,
          })

          if (!critique) break

          setLastCritique({ text: critique.critique_text, scores: critique.scores })

          if (critique.issue_type === 'done' || !critique.made_progress) break

          // Refine
          setIterationStatus({ pass, maxPasses: MAX_PASSES, phase: 'refining' })

          if (critique.issue_type === 'material' || critique.issue_type === 'both') {
            if (critique.actions && critique.actions.length > 0) {
              onResult({ actions: critique.actions, explanation: critique.critique_text })
              await waitFrame()
              await waitFrame()
            }
          }

          if (critique.issue_type === 'structural' || critique.issue_type === 'both') {
            const augmented = `${prompt}\n\nPrevious attempt critique: ${critique.critique_text}`
            const refined = await callAssistantApi({ mode: 'build', prompt: augmented })
            if (refined) {
              onResult(refined)
              await waitFrame()
              await waitFrame()
            }
          }

          previousScore = critique.quality_score
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error'
        setError(msg)
        setStatus('error')
      } finally {
        setIterationStatus(null)
        setStatus((s) => (s === 'loading' ? 'idle' : s))
      }
    },
    [callAssistantApi, callCritiqueApi],
  )

  const bulkChange = useCallback(
    async (prompt: string, currentAvatar: PlacedBitContext[]): Promise<AssistantResult | null> => {
      setStatus('loading')
      setError(null)
      try {
        const result = await callAssistantApi({ mode: 'bulk_change', prompt, currentAvatar })
        setStatus('idle')
        return result
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error'
        setError(msg)
        setStatus('error')
        return null
      }
    },
    [callAssistantApi],
  )

  return { status, error, iterationStatus, lastCritique, buildAvatarWithRefinement, bulkChange }
}
