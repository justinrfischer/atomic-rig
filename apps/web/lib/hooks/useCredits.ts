'use client'

import { useState, useEffect, useCallback, useRef } from 'react'

export interface CreditBalance {
  remaining: number
  totalPurchased: number
  freeTrialUsed: boolean
}

/**
 * Hook to fetch and track the user's credit balance.
 * Polls on an interval and can be manually refreshed.
 */
export function useCredits(options: { pollIntervalMs?: number } = {}) {
  const { pollIntervalMs = 30000 } = options
  const [balance, setBalance] = useState<CreditBalance | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const consecutiveErrors = useRef(0)

  const fetchCredits = useCallback(async () => {
    try {
      const response = await fetch('/api/user-credits')
      if (!response.ok) {
        // User may not be signed in — return null balance
        if (response.status === 401) {
          setBalance(null)
          setIsLoading(false)
          return
        }
        // Rate limited — just skip this cycle silently
        if (response.status === 429) {
          return
        }
        // Don't throw — just keep previous balance
        consecutiveErrors.current++
        if (consecutiveErrors.current <= 1) {
          console.warn(`[useCredits] API returned ${response.status}`)
        }
        setError('Credits temporarily unavailable')
        return
      }

      // Guard against non-JSON responses (e.g. HTML error pages)
      const contentType = response.headers.get('content-type') || ''
      if (!contentType.includes('application/json')) {
        consecutiveErrors.current++
        if (consecutiveErrors.current <= 1) {
          console.warn('[useCredits] Non-JSON response:', contentType)
        }
        setError('Credits temporarily unavailable')
        return
      }

      const data = await response.json()
      if (data.success) {
        consecutiveErrors.current = 0
        setBalance({
          remaining: data.remaining,
          totalPurchased: data.totalPurchased,
          freeTrialUsed: data.freeTrialUsed,
        })
        setError(null)
      } else {
        consecutiveErrors.current++
        console.warn('[useCredits] API returned success=false:', data.error)
        setError(data.error || 'Failed to fetch credits')
      }
    } catch (err) {
      consecutiveErrors.current++
      // Only log once, not on every poll
      if (consecutiveErrors.current <= 1) {
        console.warn('[useCredits] Fetch error:', err)
      }
      setError('Credits temporarily unavailable')
    } finally {
      setIsLoading(false)
    }
  }, [])

  // Initial fetch
  useEffect(() => {
    fetchCredits()
  }, [fetchCredits])

  // Poll for updates (stops after 3 consecutive errors)
  useEffect(() => {
    if (pollIntervalMs <= 0) return
    const interval = setInterval(() => {
      if (consecutiveErrors.current >= 3) return
      fetchCredits()
    }, pollIntervalMs)
    return () => clearInterval(interval)
  }, [fetchCredits, pollIntervalMs])

  return {
    balance,
    isLoading,
    error,
    refresh: fetchCredits,
    hasCredits: (balance?.remaining ?? 0) > 0,
  }
}
