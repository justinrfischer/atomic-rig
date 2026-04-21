/**
 * Subscription Manager
 *
 * Defines subscription plan metadata and tier resolution helpers.
 * Mirrors the pattern of lib/creditManager.ts.
 */

import type { SubscriptionTier } from './types/marketplace'

export type { SubscriptionTier }

// ---------------------------------------------------------------------------
// Plan definitions
// ---------------------------------------------------------------------------

export const SUBSCRIPTION_PLANS = {
  pro: {
    id: 'pro' as const,
    name: 'Pro',
    priceUsd: 10,
    stripePriceId: process.env.STRIPE_PRICE_PRO_MONTHLY || '',
    features: [
      'Unlimited avatar saves',
      'GLB download at 2048px (personal use)',
      '5 AI generation credits / month',
      'AI assistant — build from prompt, bulk changes',
      'Early access to new platform bits',
    ],
  },
  dev: {
    id: 'dev' as const,
    name: 'Dev',
    priceUsd: 25,
    stripePriceId: process.env.STRIPE_PRICE_DEV_MONTHLY || '',
    features: [
      'Everything in Pro',
      'Commercial use license on all downloads and purchases',
      'GLB export at 4096px option',
      'Roblox R15 FBX export',
      '"Send to Roblox" — 10 pushes/month',
      '15 AI generation credits / month',
    ],
  },
  studio: {
    id: 'studio' as const,
    name: 'Studio',
    priceUsd: 100,
    stripePriceId: process.env.STRIPE_PRICE_STUDIO_MONTHLY || '',
    features: [
      'Everything in Dev',
      '5 team seats',
      'Shared team library',
      'API access',
      '50 AI generation credits / month',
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
 * Order: studio >= dev >= pro >= beta >= free
 */
export function tierAtLeast(tierA: SubscriptionTier, tierB: SubscriptionTier): boolean {
  const rank: Record<SubscriptionTier, number> = { free: 0, beta: 1, pro: 2, dev: 3, studio: 4 }
  return rank[tierA] >= rank[tierB]
}

/**
 * Returns the maximum atlas texture resolution (px) for a given subscription tier.
 * Free tier: 512px — visible quality ceiling, no watermark.
 * Pro / beta: 2048px — production quality.
 * Dev / Studio: 4096px — highest quality option.
 */
export function getMaxExportResolution(tier: SubscriptionTier): 512 | 2048 | 4096 {
  if (tier === 'dev' || tier === 'studio') return 4096
  if (tier === 'pro' || tier === 'beta') return 2048
  return 512
}
