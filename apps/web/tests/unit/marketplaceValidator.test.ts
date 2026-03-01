/**
 * Unit Tests — Marketplace Validator
 *
 * Tests the pure server-safe functions exported from lib/marketplaceValidator.ts:
 *   - isListingPublishable   (at least one platform passed)
 *   - sanitisePlatformStats  (server-side fraud check)
 *
 * Three.js-heavy imports are mocked at the module level so the tests run in
 * Node/jsdom without a WebGL context.
 */

import { describe, it, expect, vi } from 'vitest'
import type { PlatformStats, PlatformValidationResult } from '@/lib/types/marketplace'

// ---------------------------------------------------------------------------
// Mock Three.js-dependent modules before importing the validator
// ---------------------------------------------------------------------------
vi.mock('@/lib/exportFormatter', () => ({
  applyFormatters: vi.fn(),
  estimateTriangleCount: vi.fn(),
}))

vi.mock('@/lib/exportTargets/vrchat', () => ({
  vrchatPCTarget: {
    id: 'vrchat-pc',
    label: 'VRChat PC',
    limits: { triangles: 70_000, bones: 256, skinnedMeshes: 8, materials: 16 },
    validator: vi.fn(() => ({ valid: true, errors: [], warnings: [] })),
  },
  vrchatQuestTarget: {
    id: 'vrchat-quest',
    label: 'VRChat Quest',
    limits: { triangles: 20_000, bones: 150, skinnedMeshes: 4, materials: 4 },
    validator: vi.fn(() => ({ valid: true, errors: [], warnings: [] })),
  },
}))

// Only import AFTER mocks are registered
import {
  isListingPublishable,
  sanitisePlatformStats,
  MAX_LISTING_TRIANGLES,
} from '@/lib/marketplaceValidator'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makePassedResult(overrides: Partial<PlatformValidationResult> = {}): PlatformValidationResult {
  return {
    passed: true,
    rank: 'Good',
    triCount: 18_000,
    boneCount: 80,
    skinnedMeshCount: 1,
    materialCount: 2,
    errors: [],
    warnings: [],
    ...overrides,
  }
}

function makeFailedResult(overrides: Partial<PlatformValidationResult> = {}): PlatformValidationResult {
  return {
    passed: false,
    rank: 'VeryPoor',
    triCount: 250_000,
    boneCount: 600,
    skinnedMeshCount: 20,
    materialCount: 64,
    errors: ['Triangle count exceeds maximum.'],
    warnings: [],
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// isListingPublishable
// ---------------------------------------------------------------------------

describe('isListingPublishable', () => {
  it('returns true when at least one platform passed', () => {
    const stats: PlatformStats = {
      'vrchat-pc': makePassedResult(),
      'vrchat-quest': makeFailedResult(),
    }
    expect(isListingPublishable(stats)).toBe(true)
  })

  it('returns true when all platforms passed', () => {
    const stats: PlatformStats = {
      'vrchat-pc': makePassedResult(),
      'vrchat-quest': makePassedResult({ rank: 'Excellent', triCount: 7_000 }),
      'generic': makePassedResult(),
    }
    expect(isListingPublishable(stats)).toBe(true)
  })

  it('returns false when all platforms failed', () => {
    const stats: PlatformStats = {
      'vrchat-pc': makeFailedResult(),
      'vrchat-quest': makeFailedResult(),
    }
    expect(isListingPublishable(stats)).toBe(false)
  })

  it('returns false for an empty stats object', () => {
    expect(isListingPublishable({})).toBe(false)
  })

  it('returns false when result is undefined', () => {
    const stats: PlatformStats = {
      'vrchat-pc': undefined,
    }
    expect(isListingPublishable(stats)).toBe(false)
  })

  it('handles a single-platform generic pass', () => {
    const stats: PlatformStats = {
      'generic': makePassedResult({ rank: undefined }),
    }
    expect(isListingPublishable(stats)).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// sanitisePlatformStats
// ---------------------------------------------------------------------------

describe('sanitisePlatformStats', () => {
  it('returns null for a clean, valid stats object', () => {
    const stats: PlatformStats = {
      'vrchat-pc': makePassedResult({ triCount: 18_000 }),
    }
    expect(sanitisePlatformStats(stats)).toBeNull()
  })

  it('returns null for a failed platform with credible numbers', () => {
    const stats: PlatformStats = {
      'vrchat-quest': makeFailedResult({ triCount: 210_000 }),
    }
    expect(sanitisePlatformStats(stats)).toBeNull()
  })

  it('returns error string when triCount is negative', () => {
    const stats: PlatformStats = {
      'vrchat-pc': makePassedResult({ passed: false, triCount: -1 }),
    }
    const result = sanitisePlatformStats(stats)
    expect(result).not.toBeNull()
    expect(result).toContain('vrchat-pc')
  })

  it('returns error string when triCount is impossibly large', () => {
    const stats: PlatformStats = {
      'vrchat-pc': makePassedResult({ triCount: 99_000_000 }),
    }
    const result = sanitisePlatformStats(stats)
    expect(result).not.toBeNull()
    // Error message contains the triangle count value
    expect(result).toContain('99000000')
  })

  it('returns error string for fraudulent passed=true with huge triCount', () => {
    const stats: PlatformStats = {
      'vrchat-pc': makePassedResult({ passed: true, triCount: MAX_LISTING_TRIANGLES + 1 }),
    }
    const result = sanitisePlatformStats(stats)
    expect(result).not.toBeNull()
    expect(result).toContain('mismatch')
  })

  it('accepts triCount exactly at MAX_LISTING_TRIANGLES', () => {
    const stats: PlatformStats = {
      'vrchat-pc': makePassedResult({ passed: true, triCount: MAX_LISTING_TRIANGLES }),
    }
    expect(sanitisePlatformStats(stats)).toBeNull()
  })

  it('returns error for impossible bone count', () => {
    const stats: PlatformStats = {
      'vrchat-pc': makePassedResult({ boneCount: 99_999 }),
    }
    const result = sanitisePlatformStats(stats)
    expect(result).not.toBeNull()
    expect(result).toContain('bone')
  })

  it('returns null when boneCount is undefined (optional field)', () => {
    const stats: PlatformStats = {
      'generic': { passed: true, triCount: 1000, errors: [], warnings: [] },
    }
    expect(sanitisePlatformStats(stats)).toBeNull()
  })

  it('handles empty stats object without throwing', () => {
    expect(() => sanitisePlatformStats({})).not.toThrow()
    expect(sanitisePlatformStats({})).toBeNull()
  })

  it('ignores undefined platform entries', () => {
    const stats: PlatformStats = {
      'vrchat-pc': undefined,
      'generic': makePassedResult(),
    }
    expect(sanitisePlatformStats(stats)).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// MAX_LISTING_TRIANGLES constant
// ---------------------------------------------------------------------------

describe('MAX_LISTING_TRIANGLES', () => {
  it('is a positive number', () => {
    expect(MAX_LISTING_TRIANGLES).toBeGreaterThan(0)
  })

  it('equals 200,000 (VRChat PC "very poor" upper boundary)', () => {
    expect(MAX_LISTING_TRIANGLES).toBe(200_000)
  })
})
