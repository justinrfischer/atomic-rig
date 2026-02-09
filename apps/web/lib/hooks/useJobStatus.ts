'use client'

import { useState, useEffect, useCallback } from 'react'

export interface Job3DStatus {
  status: 'pending' | 'processing' | 'completed' | 'failed'
  progress: number
  modelUrl?: string
  thumbnailUrl?: string
  stats?: {
    polygons: number
    vertices: number
    textureSize: number
    decimated?: boolean
  }
  error?: string
}

/**
 * Hook to poll a generation job's status.
 * Polls every 2 seconds until the job completes or fails.
 * Gives up after MAX_RETRIES to prevent infinite polling.
 */
const POLL_INTERVAL_MS = 3000
const MAX_RETRIES = 60 // 60 * 3s = 3 minutes max

export function useJobStatus(jobId: string | null) {
  const [status, setStatus] = useState<Job3DStatus | null>(null)
  const [isPolling, setIsPolling] = useState(false)
  const [retryCount, setRetryCount] = useState(0)

  const fetchStatus = useCallback(async (id: string): Promise<Job3DStatus | null | 'rate-limited'> => {
    try {
      const response = await fetch(`/api/job-status/${id}`)
      if (!response.ok) {
        if (response.status === 429) {
          return 'rate-limited'
        }
        // 401 can happen transiently (e.g. browser suspended network IO)
        // The polling loop will retry automatically
        if (response.status !== 401) {
          console.warn(`[useJobStatus] Non-OK response: ${response.status}`)
        }
        return null
      }
      const data = await response.json()
      if (!data.success) return null
      return {
        status: data.status,
        progress: data.progress,
        modelUrl: data.modelUrl,
        thumbnailUrl: data.thumbnailUrl,
        stats: data.stats,
        error: data.error,
      } as Job3DStatus
    } catch {
      // Network errors (ERR_NETWORK_IO_SUSPENDED, etc.) are expected when
      // the browser throttles background tabs — polling will retry
      return null
    }
  }, [])

  useEffect(() => {
    if (!jobId) {
      setStatus(null)
      setIsPolling(false)
      setRetryCount(0)
      return
    }

    setIsPolling(true)
    setRetryCount(0)
    let cancelled = false
    let retries = 0

    const poll = async () => {
      let backoff = POLL_INTERVAL_MS
      while (!cancelled) {
        const result = await fetchStatus(jobId)
        if (cancelled) break

        if (result === 'rate-limited') {
          // Exponential backoff on 429: 6s, 12s, 24s, cap at 30s
          backoff = Math.min(backoff * 2, 30000)
          await new Promise((resolve) => setTimeout(resolve, backoff))
          continue
        }

        if (result) {
          setStatus(result)
          retries = 0 // Reset on successful fetch
          setRetryCount(0)
          backoff = POLL_INTERVAL_MS // Reset backoff on success
          if (result.status === 'completed' || result.status === 'failed') {
            setIsPolling(false)
            break
          }
        } else {
          retries++
          setRetryCount(retries)
          if (retries >= MAX_RETRIES) {
            setStatus({
              status: 'failed',
              progress: 0,
              error: 'Connection lost — please check your generation history for results.',
            })
            setIsPolling(false)
            break
          }
        }

        // Wait before next poll
        await new Promise((resolve) => setTimeout(resolve, backoff))
      }
    }

    poll()

    return () => {
      cancelled = true
      setIsPolling(false)
    }
  }, [jobId, fetchStatus])

  return { status, isPolling }
}
