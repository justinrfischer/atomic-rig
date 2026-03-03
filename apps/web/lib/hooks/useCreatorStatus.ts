'use client'

import { useState, useEffect } from 'react'
import { useAuth } from '@clerk/nextjs'

/**
 * Returns whether the current user has a creator account (terms accepted).
 * Fetches once on mount; resolves to false for unauthenticated users.
 */
export function useCreatorStatus() {
  const { isSignedIn } = useAuth()
  const [isCreator, setIsCreator] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!isSignedIn) {
      setIsCreator(false)
      setLoading(false)
      return
    }
    fetch('/api/marketplace/creator/status')
      .then(r => r.json())
      .then(d => setIsCreator(d.isCreator === true))
      .catch(() => setIsCreator(false))
      .finally(() => setLoading(false))
  }, [isSignedIn])

  return { isCreator, loading }
}
