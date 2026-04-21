/**
 * Auth Helpers
 *
 * Shared utilities for reading session-level auth context inside API routes.
 *
 * Tier resolution via session claims:
 *   Once the Pre-Phase subscription webhook is in place (S.2), Clerk bakes
 *   `publicMetadata.tier` into every JWT session claim. This means API routes
 *   can read the tier without an extra Clerk API call:
 *
 *     const { sessionClaims } = await auth()
 *     const tier = getSessionTier(sessionClaims)
 *
 * Until the Pre-Phase is complete, `getSessionTier` returns 'free' for
 * everyone. Gated features (download GLB, etc.) will be unblocked once the
 * Pre-Phase S.2.1 Clerk session token customisation is applied.
 */

import type { SubscriptionTier } from './types/marketplace'

export type { SubscriptionTier }

/**
 * Read the subscription tier from Clerk session claims.
 *
 * The `tier` claim is set by the Clerk session token customisation (Pre-Phase S.2.1):
 *   { "tier": "{{user.public_metadata.tier}}" }
 *
 * Until that customisation is applied, the claim is absent and this returns 'free'.
 */
export function getSessionTier(
  sessionClaims: Record<string, unknown> | null | undefined
): SubscriptionTier {
  if (!sessionClaims) return 'free'
  const tier = sessionClaims.tier
  if (tier === 'studio') return 'studio'
  if (tier === 'dev') return 'dev'
  if (tier === 'beta') return 'beta'
  if (tier === 'pro') {
    // Check if this is a time-limited VIP trial that has expired
    const expires = sessionClaims.pro_trial_expires_at
    if (typeof expires === 'string' && new Date(expires) < new Date()) {
      return 'free'
    }
    return 'pro'
  }
  return 'free'
}

/**
 * Returns true if the user identified by `sessionClaims` has at least the
 * required tier level.
 *
 * Tier order: studio >= dev >= pro >= beta >= free
 */
export function hasRequiredTier(
  sessionClaims: Record<string, unknown> | null | undefined,
  required: SubscriptionTier
): boolean {
  const rank: Record<SubscriptionTier, number> = { free: 0, beta: 1, pro: 2, dev: 3, studio: 4 }
  const actual = getSessionTier(sessionClaims)
  return rank[actual] >= rank[required]
}
