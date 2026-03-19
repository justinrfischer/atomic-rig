/**
 * Credit Manager
 * 
 * Handles credit balance queries, purchase logic, and free trial grants.
 * Used by API routes (server-side) for credit operations.
 */

// Credit pack definitions
export const CREDIT_PACKS = {
  starter: {
    id: 'starter',
    name: 'Starter Pack',
    credits: 25,
    priceUsd: 5.00,
    pricePerGeneration: 0.20,
    stripePriceId: process.env.STRIPE_PRICE_STARTER || '',
  },
  recommended: {
    id: 'recommended',
    name: 'Creator Pack',
    credits: 60,
    priceUsd: 10.00,
    pricePerGeneration: 0.17,
    stripePriceId: process.env.STRIPE_PRICE_RECOMMENDED || '',
    recommended: true,
  },
  pro: {
    id: 'pro',
    name: 'Pro Pack',
    credits: 175,
    priceUsd: 25.00,
    pricePerGeneration: 0.14,
    stripePriceId: process.env.STRIPE_PRICE_PRO || '',
  },
} as const

export type CreditPackId = keyof typeof CREDIT_PACKS

export interface CreditBalance {
  remaining: number
  totalPurchased: number
  freeTrialUsed: boolean
}

// Credits consumed per generation, by quality preset
export const QUALITY_CREDIT_COSTS = {
  fast: 1,
  balanced: 2,
  high: 3,
} as const

export type QualityPreset = keyof typeof QUALITY_CREDIT_COSTS

// Rate limits
export const RATE_LIMITS = {
  MAX_CONCURRENT_JOBS: 5,
  MAX_DAILY_GENERATIONS: 50,
  FREE_TRIAL_CREDITS: 5,
} as const

/**
 * Get a credit pack by its Stripe price ID
 */
export function getCreditPackByPriceId(stripePriceId: string) {
  return Object.values(CREDIT_PACKS).find(
    (pack) => pack.stripePriceId === stripePriceId
  )
}

/**
 * Get a credit pack by its ID
 */
export function getCreditPack(packId: CreditPackId) {
  return CREDIT_PACKS[packId]
}

/**
 * Get all available credit packs (for display)
 */
export function getAllCreditPacks() {
  return Object.values(CREDIT_PACKS)
}
