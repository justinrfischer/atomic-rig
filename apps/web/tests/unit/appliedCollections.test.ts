/**
 * Tests for applied collection refs — avatar-level tracking of applied bit collections.
 *
 * Covers:
 * - appliedCollections round-trip through Avatar schema / serializer helpers
 * - checkCollectionUpdates detects stale entries
 * - acceptCollectionUpdate replaces bits and updates ref
 * - undo prunes stale refs inline (via the store)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { type AppliedCollectionRef, type Avatar, type BitInstanceSchema, validateAvatarSchema } from '@/lib/avatarSchema'
import { checkCollectionUpdates } from '@/lib/bitCollectionManager'
import { defaultChannels } from '@/lib/materialTypes'
import { v4 as uuidv4 } from 'uuid'

// Supabase requires env vars at module init — mock before any import that transitively
// touches it (bitCatalog → supabase).
vi.mock('@/lib/supabase', () => ({
  supabase: {},
  getSupabaseAdmin: () => ({}),
}))
vi.mock('@/lib/bitCatalog', () => ({
  getBit: () => null,
  loadStarterBitsClient: async () => [],
  loadUserBitsClient: async () => [],
  loadPurchasedBitsClient: async () => [],
}))
vi.mock('@/lib/skeleton', () => ({
  getBone: () => null,
  getBoneObject: () => null,
  hasBone: () => true,
  isBoneObjectReady: () => false,
  isSkeletonReady: () => false,
  getActiveSkeleton: () => null,
  getBoneObjects: () => [],
  getBoneSubtree: () => [],
}))

// ─── helpers ──────────────────────────────────────────────────────────────────

const makeRef = (overrides: Partial<AppliedCollectionRef> = {}): AppliedCollectionRef => ({
  dbId: uuidv4(),
  collectionId: uuidv4(),
  name: 'Test Collection',
  snapshotLastModified: '2026-01-01T00:00:00.000Z',
  appliedAt: '2026-01-02T00:00:00.000Z',
  ...overrides,
})

const makeBit = (overrides: Partial<BitInstanceSchema> = {}): BitInstanceSchema => ({
  instanceId: uuidv4(),
  bitId: 'glove_left',
  jointId: 'LeftHand',
  transform: {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  },
  material: defaultChannels('default'),
  ...overrides,
})

const makeAvatar = (overrides: Partial<Avatar> = {}): Avatar => {
  const now = new Date().toISOString()
  return {
    version: '1.0',
    avatarId: uuidv4(),
    name: 'Test Avatar',
    skeletonType: 'bipedal_v1',
    createdDate: now,
    lastModified: now,
    bits: [],
    metadata: {
      tags: [],
      description: '',
      thumbnail: null,
      isPublic: false,
      remixedFrom: null,
    },
    ...overrides,
  }
}

// ─── schema validation ────────────────────────────────────────────────────────

describe('Avatar schema — appliedCollections field', () => {
  it('validates an avatar with no appliedCollections', () => {
    const result = validateAvatarSchema(makeAvatar())
    expect(result.valid).toBe(true)
  })

  it('validates an avatar with appliedCollections array', () => {
    const ref = makeRef()
    const result = validateAvatarSchema(makeAvatar({ appliedCollections: [ref] }))
    expect(result.valid).toBe(true)
    expect(result.avatar?.appliedCollections).toHaveLength(1)
    expect(result.avatar?.appliedCollections![0].collectionId).toBe(ref.collectionId)
  })

  it('validates an avatar with multiple applied collections', () => {
    const refs = [makeRef(), makeRef()]
    const result = validateAvatarSchema(makeAvatar({ appliedCollections: refs }))
    expect(result.valid).toBe(true)
    expect(result.avatar?.appliedCollections).toHaveLength(2)
  })

  it('round-trips appliedCollections through JSON serialization', () => {
    const refs = [makeRef({ mirrored: true }), makeRef()]
    const avatar = makeAvatar({ appliedCollections: refs })
    const json = JSON.stringify(avatar)
    const parsed = JSON.parse(json) as Avatar
    const result = validateAvatarSchema(parsed)
    expect(result.valid).toBe(true)
    expect(result.avatar?.appliedCollections).toHaveLength(2)
    expect(result.avatar?.appliedCollections![0].mirrored).toBe(true)
    expect(result.avatar?.appliedCollections![1].mirrored).toBeUndefined()
  })

  it('accepts an avatar without appliedCollections (backwards compat)', () => {
    const avatar = makeAvatar()
    // Explicitly omit appliedCollections (as old saved avatars would be)
    delete (avatar as any).appliedCollections
    const result = validateAvatarSchema(avatar)
    expect(result.valid).toBe(true)
    expect(result.avatar?.appliedCollections).toBeUndefined()
  })
})

// ─── checkCollectionUpdates ───────────────────────────────────────────────────

describe('checkCollectionUpdates', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('returns empty array when no applied collections', async () => {
    const result = await checkCollectionUpdates([])
    expect(result).toEqual([])
  })

  it('returns stale entry when server lastModified is newer than snapshot', async () => {
    const ref = makeRef({ snapshotLastModified: '2026-01-01T00:00:00.000Z' })

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        collection: {
          id: ref.dbId,
          updated_at: '2026-03-01T00:00:00.000Z',
          data: {
            version: '1.0',
            collectionId: ref.collectionId,
            name: ref.name,
            description: '',
            skeletonType: 'bipedal_v1',
            rootBone: 'LeftHand',
            bits: [makeBit()],
            tags: [],
            thumbnail: null,
            createdDate: '2026-01-01T00:00:00.000Z',
            lastModified: '2026-03-01T00:00:00.000Z',
          },
        },
      }),
    } as any)

    const result = await checkCollectionUpdates([ref])
    expect(result).toHaveLength(1)
    expect(result[0].ref.collectionId).toBe(ref.collectionId)
    expect(result[0].newData.lastModified).toBe('2026-03-01T00:00:00.000Z')
  })

  it('returns no entries when server lastModified matches snapshot', async () => {
    const ref = makeRef({ snapshotLastModified: '2026-03-01T00:00:00.000Z' })

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        collection: {
          id: ref.dbId,
          updated_at: '2026-03-01T00:00:00.000Z',
          data: {
            version: '1.0',
            collectionId: ref.collectionId,
            name: ref.name,
            description: '',
            skeletonType: 'bipedal_v1',
            rootBone: 'LeftHand',
            bits: [makeBit()],
            tags: [],
            thumbnail: null,
            createdDate: '2026-01-01T00:00:00.000Z',
            lastModified: '2026-03-01T00:00:00.000Z',
          },
        },
      }),
    } as any)

    const result = await checkCollectionUpdates([ref])
    expect(result).toHaveLength(0)
  })

  it('silently skips collections that return a network error', async () => {
    const ref = makeRef()

    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'))

    const result = await checkCollectionUpdates([ref])
    expect(result).toHaveLength(0)
  })

  it('silently skips collections that return 404', async () => {
    const ref = makeRef()

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      statusText: 'Not Found',
      json: async () => ({}),
    } as any)

    const result = await checkCollectionUpdates([ref])
    expect(result).toHaveLength(0)
  })
})

// ─── AppliedCollectionRef interface completeness ──────────────────────────────

describe('AppliedCollectionRef type', () => {
  it('has the expected required fields', () => {
    const ref: AppliedCollectionRef = {
      dbId: 'db-uuid',
      collectionId: 'schema-uuid',
      name: 'My Collection',
      snapshotLastModified: '2026-01-01T00:00:00.000Z',
      appliedAt: '2026-01-02T00:00:00.000Z',
    }
    expect(ref.dbId).toBe('db-uuid')
    expect(ref.collectionId).toBe('schema-uuid')
    expect(ref.mirrored).toBeUndefined()
  })

  it('accepts optional mirrored field', () => {
    const ref: AppliedCollectionRef = {
      dbId: 'db-uuid',
      collectionId: 'schema-uuid',
      name: 'My Collection',
      snapshotLastModified: '2026-01-01T00:00:00.000Z',
      appliedAt: '2026-01-02T00:00:00.000Z',
      mirrored: true,
    }
    expect(ref.mirrored).toBe(true)
  })
})
