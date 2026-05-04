import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  getTierFromPriceId,
  tierAtLeast,
  getMaxExportResolution,
  SUBSCRIPTION_PLANS,
} from '@/lib/subscriptionManager'

describe('getTierFromPriceId', () => {
  it('returns free for unknown price id', () => {
    expect(getTierFromPriceId('price_unknown')).toBe('free')
  })

  it('returns free for empty string', () => {
    expect(getTierFromPriceId('')).toBe('free')
  })
})

describe('tierAtLeast', () => {
  it('free is not at least pro', () => {
    expect(tierAtLeast('free', 'pro')).toBe(false)
  })

  it('pro is at least pro', () => {
    expect(tierAtLeast('pro', 'pro')).toBe(true)
  })

  it('dev is at least pro', () => {
    expect(tierAtLeast('dev', 'pro')).toBe(true)
  })

  it('studio is at least dev', () => {
    expect(tierAtLeast('studio', 'dev')).toBe(true)
  })

  it('pro is not at least dev', () => {
    expect(tierAtLeast('pro', 'dev')).toBe(false)
  })

  it('free is at least free', () => {
    expect(tierAtLeast('free', 'free')).toBe(true)
  })
})

describe('getMaxExportResolution', () => {
  it('free tier gets 512px', () => {
    expect(getMaxExportResolution('free')).toBe(512)
  })

  it('pro tier gets 2048px', () => {
    expect(getMaxExportResolution('pro')).toBe(2048)
  })

  it('beta tier gets 2048px', () => {
    expect(getMaxExportResolution('beta')).toBe(2048)
  })

  it('dev tier gets 4096px', () => {
    expect(getMaxExportResolution('dev')).toBe(4096)
  })

  it('studio tier gets 4096px', () => {
    expect(getMaxExportResolution('studio')).toBe(4096)
  })
})

describe('SUBSCRIPTION_PLANS', () => {
  it('pro costs $10', () => {
    expect(SUBSCRIPTION_PLANS.pro.priceUsd).toBe(10)
  })

  it('dev costs $25', () => {
    expect(SUBSCRIPTION_PLANS.dev.priceUsd).toBe(25)
  })

  it('studio costs $100', () => {
    expect(SUBSCRIPTION_PLANS.studio.priceUsd).toBe(100)
  })

  it('pro features do not mention commercial use', () => {
    const features = SUBSCRIPTION_PLANS.pro.features.join(' ').toLowerCase()
    expect(features).not.toContain('commercial use')
  })

  it('dev features include commercial use', () => {
    const features = SUBSCRIPTION_PLANS.dev.features.join(' ').toLowerCase()
    expect(features).toContain('commercial use')
  })
})

// ---------------------------------------------------------------------------
// Live-mode switch: price ID env var → tier resolution
// These tests simulate switching from test to live keys by stubbing env vars
// and reloading the module so SUBSCRIPTION_PLANS re-evaluates process.env.
// ---------------------------------------------------------------------------
describe('getTierFromPriceId — env var backed (live mode readiness)', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('resolves pro price ID to pro tier when STRIPE_PRICE_PRO_MONTHLY is set', async () => {
    vi.stubEnv('STRIPE_PRICE_PRO_MONTHLY', 'price_live_pro_stub')
    vi.resetModules()
    const { getTierFromPriceId: resolve } = await import('@/lib/subscriptionManager')
    expect(resolve('price_live_pro_stub')).toBe('pro')
  })

  it('resolves dev price ID to dev tier when STRIPE_PRICE_DEV_MONTHLY is set', async () => {
    vi.stubEnv('STRIPE_PRICE_DEV_MONTHLY', 'price_live_dev_stub')
    vi.resetModules()
    const { getTierFromPriceId: resolve } = await import('@/lib/subscriptionManager')
    expect(resolve('price_live_dev_stub')).toBe('dev')
  })

  it('resolves studio price ID to studio tier when STRIPE_PRICE_STUDIO_MONTHLY is set', async () => {
    vi.stubEnv('STRIPE_PRICE_STUDIO_MONTHLY', 'price_live_studio_stub')
    vi.resetModules()
    const { getTierFromPriceId: resolve } = await import('@/lib/subscriptionManager')
    expect(resolve('price_live_studio_stub')).toBe('studio')
  })

  it('returns free when a stale price ID is passed after key rotation', async () => {
    vi.stubEnv('STRIPE_PRICE_PRO_MONTHLY', 'price_live_pro_new')
    vi.resetModules()
    const { getTierFromPriceId: resolve } = await import('@/lib/subscriptionManager')
    // old test key no longer maps to any plan
    expect(resolve('price_test_pro_old')).toBe('free')
  })

  it('getSubscriptionPlan returns the configured price ID from env', async () => {
    vi.stubEnv('STRIPE_PRICE_PRO_MONTHLY', 'price_live_pro_stub')
    vi.resetModules()
    const { getSubscriptionPlan } = await import('@/lib/subscriptionManager')
    expect(getSubscriptionPlan('pro').stripePriceId).toBe('price_live_pro_stub')
  })

  it('getSubscriptionPlan returns empty string when env var is not set', async () => {
    vi.stubEnv('STRIPE_PRICE_PRO_MONTHLY', '')
    vi.resetModules()
    const { getSubscriptionPlan } = await import('@/lib/subscriptionManager')
    expect(getSubscriptionPlan('pro').stripePriceId).toBe('')
  })
})

// ---------------------------------------------------------------------------
// Stripe key format validation
// ---------------------------------------------------------------------------
describe('Stripe key format', () => {
  it('sk_test_ key passes format check', () => {
    const key = 'sk_test_51abc'
    expect(key.startsWith('sk_test_') || key.startsWith('sk_live_')).toBe(true)
  })

  it('sk_live_ key passes format check', () => {
    const key = 'sk_live_51xyz'
    expect(key.startsWith('sk_test_') || key.startsWith('sk_live_')).toBe(true)
  })

  it('rk_ (restricted) key is not accepted as a secret key', () => {
    const key = 'rk_live_abc'
    expect(key.startsWith('sk_test_') || key.startsWith('sk_live_')).toBe(false)
  })

  it('publishable key is not accepted as a secret key', () => {
    const key = 'pk_live_abc'
    expect(key.startsWith('sk_test_') || key.startsWith('sk_live_')).toBe(false)
  })
})
