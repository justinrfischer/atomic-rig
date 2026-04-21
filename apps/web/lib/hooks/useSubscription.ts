'use client'

import { useEffect, useState } from 'react'
import { useAuth } from '@clerk/nextjs'
import { getSessionTier, hasRequiredTier } from '@/lib/auth'
import type { SubscriptionTier } from '@/lib/types/marketplace'

/**
 * Hook for reading the current user's subscription tier on the client.
 *
 * Reads from Clerk's session claims if available, falls back to free.
 * Returns the tier and utility methods for checking access.
 */
export function useSubscription() {
  const { isLoaded, isSignedIn, sessionClaims } = useAuth()
  const [tier, setTier] = useState<SubscriptionTier>('free')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!isLoaded) return

    if (!isSignedIn) {
      setTier('free')
      setLoading(false)
      return
    }

    // Extract tier from session claims (baked in by Clerk token customisation)
    const tier = getSessionTier(sessionClaims as Record<string, unknown> | null)
    setTier(tier)
    setLoading(false)
  }, [isLoaded, isSignedIn, sessionClaims])

  /**
   * Returns true if the user's tier meets or exceeds the required tier.
   * Tier order: dev >= pro >= beta >= free
   */
  function atLeast(required: SubscriptionTier): boolean {
    return hasRequiredTier(
      isSignedIn ? (sessionClaims as Record<string, unknown> | null) : null,
      required
    )
  }

  return {
    tier,
    loading,
    isSignedIn,
    atLeast,
  }
}
