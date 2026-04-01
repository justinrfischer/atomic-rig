/**
 * Subscription Manager
 *
 * Defines subscription plan metadata and tier resolution helpers.
 * Mirrors the pattern of lib/creditManager.ts.
 *
 * NOTE: Stripe products for these plans have NOT been created yet (Pre-Phase S.1).
 *       The Stripe price IDs will be added to env vars once products are created.
 *       Tier display names (e.g. 'Pro', 'Dev') are pending a naming decision —
 *       update SUBSCRIPTION_PLANS[].name and the Stripe product names together.
 */

import type { SubscriptionTier } from './types/marketplace'

export type { SubscriptionTier }

// ---------------------------------------------------------------------------
// Plan definitions
// ---------------------------------------------------------------------------
// TODO (Pre-Phase S.1): Create Stripe recurring products for these plans,
//   copy the Price IDs, add to .env.local as STRIPE_PRICE_PRO_MONTHLY and
//   STRIPE_PRICE_DEV_MONTHLY, and add to Vercel environment variables.
//
// TODO: Finalise display names before Stripe product creation.

export const SUBSCRIPTION_PLANS = {
  pro: {
    id: 'pro' as const,
    /** Display name shown in UI. Update once naming is finalised. */
    name: 'Pro',
    priceUsd: 10,
    stripePriceId: process.env.STRIPE_PRICE_PRO_MONTHLY || '',
    /** Features surfaced on the upgrade / pricing page */
    features: [
      'Commercial use license on all purchased items',
      'VRChat avatar exports (PC + Quest)',
      'Unlimited avatar saves',
    ],
  },
  dev: {
    id: 'dev' as const,
    /** Display name shown in UI. Update once naming is finalised. */
    name: 'Dev',
    priceUsd: 25,
    stripePriceId: process.env.STRIPE_PRICE_DEV_MONTHLY || '',
    features: [
      'Everything in Pro',
      'Roblox R15 FBX exports (Phase 2)',
      'Commercial use in published games',
      'Priority support',
    ],
  },
} as const

export type SubscriptionPlanId = keyof typeof SUBSCRIPTION_PLANS

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Resolve the subscription tier from a Stripe Price ID.
 * Used in the subscription webhook handler (Pre-Phase S.3).
 */
export function getTierFromPriceId(priceId: string): SubscriptionTier {
  for (const plan of Object.values(SUBSCRIPTION_PLANS)) {
    if (plan.stripePriceId && plan.stripePriceId === priceId) {
      return plan.id as SubscriptionTier
    }
  }
  return 'free'
}

/**
 * Get a plan definition by its internal ID.
 */
export function getSubscriptionPlan(id: SubscriptionPlanId) {
  return SUBSCRIPTION_PLANS[id]
}

/**
 * All plans in display order (for pricing page).
 */
export function getAllSubscriptionPlans() {
  return Object.values(SUBSCRIPTION_PLANS)
}

/**
 * Returns true if tierA is at least as permissive as tierB.
 *
 * Order: dev >= pro >= free
 */
export function tierAtLeast(tierA: SubscriptionTier, tierB: SubscriptionTier): boolean {
  const rank: Record<SubscriptionTier, number> = { free: 0, beta: 1, pro: 2, dev: 3 }
  return rank[tierA] >= rank[tierB]
}
