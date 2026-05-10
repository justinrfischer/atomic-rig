import { describe, it, expect, vi } from 'vitest'
import type { MarketplaceListing } from '@/lib/types/marketplace'
import { computeIntegrityWarnings } from '@/lib/marketplaceIntegrity'

function makeListing(overrides: Partial<MarketplaceListing>): MarketplaceListing {
  return {
    id: 'listing_1',
    itemType: 'bit',
    creatorId: 'user_1',
    title: 'Test',
    priceUsd: 1,
    previewImages: [],
    tags: [],
    source: 'hand-crafted',
    commercialUse: true,
    compatiblePlatforms: [],
    status: 'active',
    viewCount: 0,
    purchaseCount: 0,
    totalRevenue: 0,
    reviewCount: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

function makeSupabase(responses: Record<string, { data: unknown[] | null; error: null }>) {
  return {
    from: vi.fn((table: string) => ({
      select: vi.fn(() => ({
        in: vi.fn(() => Promise.resolve(responses[table] ?? { data: [], error: null })),
        filter: vi.fn(() => Promise.resolve(responses[`${table}_filter`] ?? { data: [], error: null })),
        or: vi.fn(() => Promise.resolve(responses[`${table}_or`] ?? { data: [], error: null })),
      })),
    })),
  }
}

// ---- Bit listings ----

describe('bit listings', () => {
  it('returns no warnings when bit exists', async () => {
    const listing = makeListing({ id: 'l1', itemType: 'bit', bitId: 'bit_1' })
    const supabase = makeSupabase({ bits: { data: [{ id: 'bit_1' }], error: null } })
    const result = await computeIntegrityWarnings([listing], supabase as any)
    expect(result.get('l1')).toBeUndefined()
  })

  it('warns when bit does not exist', async () => {
    const listing = makeListing({ id: 'l1', itemType: 'bit', bitId: 'bit_missing' })
    const supabase = makeSupabase({ bits: { data: [], error: null } })
    const result = await computeIntegrityWarnings([listing], supabase as any)
    expect(result.get('l1')).toContain('Bit not found — this listing references a deleted bit.')
  })

  it('skips bit check when bitId is absent', async () => {
    const listing = makeListing({ id: 'l1', itemType: 'bit', bitId: undefined })
    const supabase = makeSupabase({})
    const result = await computeIntegrityWarnings([listing], supabase as any)
    expect(result.get('l1')).toBeUndefined()
  })
})

// ---- Collection listings ----

describe('collection listings', () => {
  it('returns no warnings when collection and all bits exist', async () => {
    const listing = makeListing({ id: 'l1', itemType: 'collection', bitIds: ['coll_1'] })
    const collData = { id: 'coll_1', data: { bits: [{ bitId: 'bit_a' }, { bitId: 'bit_b' }] } }
    const supabase = {
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          in: vi.fn((col: string, ids: string[]) => {
            if (table === 'bit_collections') return Promise.resolve({ data: [collData], error: null })
            if (table === 'bits') return Promise.resolve({ data: [{ id: 'bit_a' }, { id: 'bit_b' }], error: null })
            return Promise.resolve({ data: [], error: null })
          }),
        })),
      })),
    }
    const result = await computeIntegrityWarnings([listing], supabase as any)
    expect(result.get('l1')).toBeUndefined()
  })

  it('warns when collection row is missing', async () => {
    const listing = makeListing({ id: 'l1', itemType: 'collection', bitIds: ['coll_missing'] })
    const supabase = {
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          in: vi.fn(() => Promise.resolve({ data: [], error: null })),
        })),
      })),
    }
    const result = await computeIntegrityWarnings([listing], supabase as any)
    expect(result.get('l1')).toContain('Collection not found — this listing references a deleted collection.')
  })

  it('warns when some bits inside the collection are missing', async () => {
    const listing = makeListing({ id: 'l1', itemType: 'collection', bitIds: ['coll_1'] })
    const collData = { id: 'coll_1', data: { bits: [{ bitId: 'bit_a' }, { bitId: 'bit_gone' }] } }
    const supabase = {
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          in: vi.fn((col: string, ids: string[]) => {
            if (table === 'bit_collections') return Promise.resolve({ data: [collData], error: null })
            if (table === 'bits') return Promise.resolve({ data: [{ id: 'bit_a' }], error: null })
            return Promise.resolve({ data: [], error: null })
          }),
        })),
      })),
    }
    const result = await computeIntegrityWarnings([listing], supabase as any)
    const w = result.get('l1') ?? []
    expect(w.some(m => m.includes('bit_gone'))).toBe(true)
  })
})

// ---- Avatar listings ----

describe('avatar listings', () => {
  it('returns no warnings when avatar, all collections, and all bits exist', async () => {
    const listing = makeListing({ id: 'l1', itemType: 'avatar', avatarId: 'av_1' })
    const avatarData = {
      id: 'av_1',
      data: { appliedCollections: [{ collectionId: 'schema_coll_1' }] },
    }
    const collData = { id: 'coll_row_1', data: { collectionId: 'schema_coll_1', bits: [{ bitId: 'bit_a' }] } }
    const supabase = {
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          in: vi.fn(() => {
            if (table === 'avatars') return Promise.resolve({ data: [avatarData], error: null })
            if (table === 'bits') return Promise.resolve({ data: [{ id: 'bit_a' }], error: null })
            return Promise.resolve({ data: [], error: null })
          }),
          filter: vi.fn(() => Promise.resolve({ data: [collData], error: null })),
        })),
      })),
    }
    const result = await computeIntegrityWarnings([listing], supabase as any)
    expect(result.get('l1')).toBeUndefined()
  })

  it('warns when avatar row is missing', async () => {
    const listing = makeListing({ id: 'l1', itemType: 'avatar', avatarId: 'av_missing' })
    const supabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          in: vi.fn(() => Promise.resolve({ data: [], error: null })),
          filter: vi.fn(() => Promise.resolve({ data: [], error: null })),
        })),
      })),
    }
    const result = await computeIntegrityWarnings([listing], supabase as any)
    expect(result.get('l1')).toContain('Avatar not found — this listing references a deleted avatar.')
  })

  it('warns when a collection referenced by the avatar is missing', async () => {
    const listing = makeListing({ id: 'l1', itemType: 'avatar', avatarId: 'av_1' })
    const avatarData = {
      id: 'av_1',
      data: { appliedCollections: [{ collectionId: 'schema_coll_gone' }] },
    }
    const supabase = {
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          in: vi.fn(() => {
            if (table === 'avatars') return Promise.resolve({ data: [avatarData], error: null })
            return Promise.resolve({ data: [], error: null })
          }),
          filter: vi.fn(() => Promise.resolve({ data: [], error: null })),
        })),
      })),
    }
    const result = await computeIntegrityWarnings([listing], supabase as any)
    const w = result.get('l1') ?? []
    expect(w.some(m => m.includes('collection'))).toBe(true)
  })

  it('warns when bits inside a referenced collection are missing', async () => {
    const listing = makeListing({ id: 'l1', itemType: 'avatar', avatarId: 'av_1' })
    const avatarData = {
      id: 'av_1',
      data: { appliedCollections: [{ collectionId: 'schema_coll_1' }] },
    }
    const collData = {
      id: 'coll_row_1',
      data: { collectionId: 'schema_coll_1', bits: [{ bitId: 'bit_a' }, { bitId: 'bit_gone' }] },
    }
    const supabase = {
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          in: vi.fn(() => {
            if (table === 'avatars') return Promise.resolve({ data: [avatarData], error: null })
            if (table === 'bits') return Promise.resolve({ data: [{ id: 'bit_a' }], error: null })
            return Promise.resolve({ data: [], error: null })
          }),
          filter: vi.fn(() => Promise.resolve({ data: [collData], error: null })),
        })),
      })),
    }
    const result = await computeIntegrityWarnings([listing], supabase as any)
    const w = result.get('l1') ?? []
    expect(w.some(m => m.includes('bit_gone'))).toBe(true)
  })
})

// ---- Mixed listing types ----

describe('mixed listing types', () => {
  it('handles empty listings array without querying DB', async () => {
    const supabase = { from: vi.fn() }
    const result = await computeIntegrityWarnings([], supabase as any)
    expect(result.size).toBe(0)
    expect(supabase.from).not.toHaveBeenCalled()
  })
})
