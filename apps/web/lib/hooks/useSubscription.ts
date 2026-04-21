'use client'

import { useUser } from '@clerk/nextjs'
import { tierAtLeast, getMaxExportResolution } from '@/lib/subscriptionManager'
import type { SubscriptionTier } from '@/lib/types/marketplace'

export interface UseSubscriptionResult {
  tier: SubscriptionTier
  isLoaded: boolean
  isSignedIn: boolean
  atLeast: (required: SubscriptionTier) => boolean
  maxExportResolution: 512 | 2048 | 4096
}

export function useSubscription(): UseSubscriptionResult {
  const { user, isLoaded, isSignedIn } = useUser()
  const raw = user?.publicMetadata?.tier
  const tier: SubscriptionTier =
    raw === 'dev' || raw === 'pro' || raw === 'studio' || raw === 'beta'
      ? (raw as SubscriptionTier)
      : 'free'

  return {
    tier,
    isLoaded,
    isSignedIn: isSignedIn ?? false,
    atLeast: (required: SubscriptionTier) => tierAtLeast(tier, required),
    maxExportResolution: getMaxExportResolution(tier),
  }
}
