import { describe, it, expect } from 'vitest'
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
