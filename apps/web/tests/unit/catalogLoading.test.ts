/**
 * Unit tests — bit catalog loading and avatar hydration
 *
 * Covers:
 *  - getBit() resolution from static catalog and custom cache
 *  - loadStarterBitsClient() populates cache, is idempotent
 *  - loadUserBitsClient() merges without wiping starter/purchased bits
 *  - hydrateStore() missing-bit warnings and success path
 *  - hydrateStoreAsync() warms catalog before resolving bits
 *  - /api/bits/catalog returns only is_starter bits (no auth required)
 *  - /api/user-bits requires auth, excludes is_starter bits,
 *    behaves identically for free / beta / pro users (bits are user-owned,
 *    not tier-gated)
 *  - /api/avatars requires auth, returns all user avatars regardless of tier
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// ---------------------------------------------------------------------------
// Shared heavy-dep mocks (kept at top so hoisting works correctly)
// ---------------------------------------------------------------------------

vi.mock('@/lib/supabase', () => ({
  supabase: {},
  getSupabaseAdmin: () => ({}),
  getSupabaseAdminAny: () => ({}),
}))

vi.mock('@/lib/skeleton', () => ({
  getBone: vi.fn(),
  getBoneObject: () => null,
  hasBone: () => false,
  getActiveSkeleton: () => null,
  getAllBoneNames: () => [],
  isBoneObjectReady: () => true,
  isSkeletonReady: () => true,
  waitForSkeleton: () => Promise.resolve(),
  getSkeletonGLTFScene: () => null,
}))

vi.mock('@/lib/skeletonLoader', () => ({}))

vi.mock('@/lib/mirrorUtils', () => ({
  swapBoneName: (n: string) => n,
  mirrorBitData: (b: unknown) => b,
  getBoneSubtree: () => [],
  isLeftBone: () => false,
  isRightBone: () => false,
  isCenterBone: () => true,
}))

vi.mock('@/lib/historyManager', () => {
  const state = { past: [], future: [], maxSize: 50 }
  return {
    createHistoryManager: () => ({ ...state }),
    recordAction: () => ({ ...state }),
    undo: () => ({ history: { ...state }, newState: null }),
    redo: () => ({ history: { ...state }, newState: null }),
    canUndo: () => false,
    canRedo: () => false,
  }
})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeBitRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'starter-bit-1',
    name: 'Starter Bit',
    model_path: '/models/bits/starter.glb',
    thumbnail_path: '/thumb/starter.png',
    category: 'details',
    tags: ['starter'],
    description: 'A starter bit',
    is_starter: true,
    display_order: 0,
    vertex_count: 100,
    upload_date: new Date().toISOString(),
    ...overrides,
  }
}

function makeAvatarRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'avatar-uuid-1',
    user_id: 'user_abc',
    name: 'Starter Avatar',
    description: null,
    data: { version: '1.0', bits: [], skeletonType: 'bipedal_v1' },
    thumbnail_url: null,
    is_public: false,
    is_starter: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// 1. getBit() — static catalog + custom cache
// ---------------------------------------------------------------------------

describe('getBit', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('returns a bit from the static catalog by ID', async () => {
    const { getBit } = await import('@/lib/bitCatalog')
    const bit = getBit('damaged-helmet')
    expect(bit).toBeDefined()
    expect(bit?.id).toBe('damaged-helmet')
  })

  it('returns undefined for an unknown ID when cache is empty', async () => {
    const { getBit } = await import('@/lib/bitCatalog')
    expect(getBit('nonexistent-bit-xyz')).toBeUndefined()
  })

  it('returns a bit registered via loadStarterBitsClient', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ bits: [makeBitRow({ id: 'test-starter' })] }),
    } as Response)

    const { loadStarterBitsClient, getBit } = await import('@/lib/bitCatalog')
    await loadStarterBitsClient()
    expect(getBit('test-starter')).toBeDefined()
    expect(getBit('test-starter')?.id).toBe('test-starter')
  })
})

// ---------------------------------------------------------------------------
// 2. loadStarterBitsClient() — cache population
// ---------------------------------------------------------------------------

describe('loadStarterBitsClient', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('populates the cache from /api/bits/catalog', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ bits: [makeBitRow({ id: 'bit-a' }), makeBitRow({ id: 'bit-b' })] }),
    } as Response)

    const { loadStarterBitsClient, getBit } = await import('@/lib/bitCatalog')
    const defs = await loadStarterBitsClient()
    expect(defs).toHaveLength(2)
    expect(getBit('bit-a')).toBeDefined()
    expect(getBit('bit-b')).toBeDefined()
  })

  it('does not duplicate cache entries when called twice with the same bits', async () => {
    const row = makeBitRow({ id: 'bit-once' })
    global.fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ bits: [row] }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ bits: [row] }) } as Response)

    const { loadStarterBitsClient, getAllBits } = await import('@/lib/bitCatalog')
    await loadStarterBitsClient()
    await loadStarterBitsClient()
    const custom = getAllBits().filter(b => b.id === 'bit-once')
    expect(custom).toHaveLength(1)
  })

  it('returns [] gracefully when the fetch fails', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({ ok: false } as Response)
    const { loadStarterBitsClient } = await import('@/lib/bitCatalog')
    const result = await loadStarterBitsClient()
    expect(result).toEqual([])
  })

  it('returns [] gracefully when fetch throws', async () => {
    global.fetch = vi.fn().mockRejectedValueOnce(new Error('network'))
    const { loadStarterBitsClient } = await import('@/lib/bitCatalog')
    const result = await loadStarterBitsClient()
    expect(result).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// 3. loadUserBitsClient() — merges without wiping starter bits
// ---------------------------------------------------------------------------

describe('loadUserBitsClient', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('adds user bits to the cache', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ bits: [{ id: 'user-bit-1', name: 'My Bit', model_path: '/m.glb', category: 'details', tags: [] }] }),
      } as Response)

    const { loadUserBitsClient, getBit } = await import('@/lib/bitCatalog')
    await loadUserBitsClient()
    expect(getBit('user-bit-1')).toBeDefined()
  })

  it('does not wipe starter bits already in cache', async () => {
    global.fetch = vi.fn()
      // First call: loadStarterBitsClient
      .mockResolvedValueOnce({ ok: true, json: async () => ({ bits: [makeBitRow({ id: 'starter-x' })] }) } as Response)
      // Second call: loadUserBitsClient
      .mockResolvedValueOnce({ ok: true, json: async () => ({ bits: [{ id: 'user-y', name: 'User Bit', model_path: '/u.glb', category: 'details', tags: [] }] }) } as Response)

    const { loadStarterBitsClient, loadUserBitsClient, getBit } = await import('@/lib/bitCatalog')
    await loadStarterBitsClient()
    await loadUserBitsClient()

    // Both should be resolvable after the merge
    expect(getBit('starter-x')).toBeDefined()
    expect(getBit('user-y')).toBeDefined()
  })

  it('updates an existing user bit entry (re-uploading same bit)', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ bits: [{ id: 'user-bit-1', name: 'Old Name', model_path: '/old.glb', category: 'details', tags: [] }] }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ bits: [{ id: 'user-bit-1', name: 'New Name', model_path: '/new.glb', category: 'details', tags: [] }] }) } as Response)

    const { loadUserBitsClient, getBit } = await import('@/lib/bitCatalog')
    await loadUserBitsClient()
    await loadUserBitsClient()

    expect(getBit('user-bit-1')?.name).toBe('New Name')
    // Should still be only one entry
    const { getAllBits } = await import('@/lib/bitCatalog')
    expect(getAllBits().filter(b => b.id === 'user-bit-1')).toHaveLength(1)
  })

  it('returns [] and preserves existing cache on fetch failure', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ bits: [makeBitRow({ id: 'keep-me' })] }) } as Response)
      .mockResolvedValueOnce({ ok: false } as Response)

    const { loadStarterBitsClient, loadUserBitsClient, getBit } = await import('@/lib/bitCatalog')
    await loadStarterBitsClient()
    const result = await loadUserBitsClient()
    expect(result).toEqual([])
    // Starter bit should still be in cache
    expect(getBit('keep-me')).toBeDefined()
  })
})

// ---------------------------------------------------------------------------
// 4. hydrateStore() — missing bit warnings
// ---------------------------------------------------------------------------

describe('hydrateStore', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  async function makeHydrateStore() {
    // Provide a minimal avatarStore mock so the module loads
    vi.doMock('@/lib/avatarStore', () => {
      const loadAvatar = vi.fn()
      return {
        useAvatarStore: {
          getState: () => ({ loadAvatar, placedBits: [], avatarId: null, currentAvatarName: '', appliedCollections: [] }),
          setState: vi.fn(),
        },
      }
    })
    const { hydrateStore } = await import('@/lib/avatarSerializer')
    return hydrateStore
  }

  it('returns a warning and populates missingBits for bits not in catalog', async () => {
    const { getBone } = await import('@/lib/skeleton')
    vi.mocked(getBone).mockReturnValue({ name: 'Hips' } as any)

    const hydrateStore = await makeHydrateStore()
    const result = hydrateStore({
      id: 'test-avatar',
      name: 'Test',
      version: '1.0',
      skeletonType: 'bipedal_v1',
      bits: [{
        instanceId: 'inst-1',
        bitId: 'nonexistent-bit',
        jointId: 'Hips',
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        material: { albedo: { color: [1,1,1] }, roughness: { value: 0.5 }, metalness: { value: 0 }, normal: { scale: 1 }, ao: { intensity: 1 }, emission: { color: [1,1,1], intensity: 0 }, clearcoat: { value: 0, roughness: 0 }, presetId: null },
        isDirty: false,
      }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    expect(result.missingBits).toContain('nonexistent-bit')
    expect(result.warnings.some(w => w.includes('nonexistent-bit'))).toBe(true)
  })

  it('loads a bit that is in the static catalog without warnings', async () => {
    const { getBone } = await import('@/lib/skeleton')
    vi.mocked(getBone).mockReturnValue({ name: 'Head' } as any)

    const hydrateStore = await makeHydrateStore()
    const result = hydrateStore({
      id: 'test-avatar-2',
      name: 'Test',
      version: '1.0',
      skeletonType: 'bipedal_v1',
      bits: [{
        instanceId: 'inst-2',
        bitId: 'damaged-helmet',
        jointId: 'Head',
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        material: { albedo: { color: [1,1,1] }, roughness: { value: 0.5 }, metalness: { value: 0 }, normal: { scale: 1 }, ao: { intensity: 1 }, emission: { color: [1,1,1], intensity: 0 }, clearcoat: { value: 0, roughness: 0 }, presetId: null },
        isDirty: false,
      }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    expect(result.missingBits).toHaveLength(0)
    expect(result.success).toBe(true)
  })

  it('does not throw when all bits are missing — returns success:true with warnings', async () => {
    const hydrateStore = await makeHydrateStore()
    const result = hydrateStore({
      id: 'empty-avatar',
      name: 'Empty',
      version: '1.0',
      skeletonType: 'bipedal_v1',
      bits: [
        {
          instanceId: 'i1', bitId: 'gone-1', jointId: 'Hips',
          transform: { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] },
          material: { albedo: { color: [1,1,1] }, roughness: { value: 0.5 }, metalness: { value: 0 }, normal: { scale: 1 }, ao: { intensity: 1 }, emission: { color: [1,1,1], intensity: 0 }, clearcoat: { value: 0, roughness: 0 }, presetId: null },
          isDirty: false,
        },
        {
          instanceId: 'i2', bitId: 'gone-2', jointId: 'Spine',
          transform: { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] },
          material: { albedo: { color: [1,1,1] }, roughness: { value: 0.5 }, metalness: { value: 0 }, normal: { scale: 1 }, ao: { intensity: 1 }, emission: { color: [1,1,1], intensity: 0 }, clearcoat: { value: 0, roughness: 0 }, presetId: null },
          isDirty: false,
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    expect(result.success).toBe(true)
    expect(result.missingBits).toHaveLength(2)
  })
})

// ---------------------------------------------------------------------------
// 5. hydrateStoreAsync() — warms starter catalog before hydrating
// ---------------------------------------------------------------------------

describe('hydrateStoreAsync', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('calls loadStarterBitsClient before hydrating bits', async () => {
    const loadStarterBitsClient = vi.fn().mockResolvedValue([])
    const loadUserBitsClient = vi.fn().mockResolvedValue([])
    vi.doMock('@/lib/bitCatalog', () => ({
      getBit: () => undefined,
      loadStarterBitsClient,
      loadUserBitsClient,
    }))
    vi.doMock('@/lib/skeleton', () => ({
      getBone: () => null,
      isBoneObjectReady: () => true,
      isSkeletonReady: () => true,
      waitForSkeleton: vi.fn().mockResolvedValue(undefined),
      getActiveSkeleton: () => null,
      getAllBoneNames: () => [],
    }))
    vi.doMock('@/lib/avatarStore', () => ({
      useAvatarStore: {
        getState: () => ({ loadAvatar: vi.fn(), placedBits: [], avatarId: null, currentAvatarName: '', appliedCollections: [] }),
        setState: vi.fn(),
      },
    }))

    const { hydrateStoreAsync } = await import('@/lib/avatarSerializer')
    await hydrateStoreAsync({
      id: 'a', name: 'A', version: '1.0', skeletonType: 'bipedal_v1', bits: [],
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    })

    expect(loadStarterBitsClient).toHaveBeenCalledOnce()
  })

})

// ---------------------------------------------------------------------------
// 6. /api/bits/catalog — no auth, only is_starter bits
// ---------------------------------------------------------------------------

// Redis mock factory — returns a controllable spy object.
function makeRedisMock(cachedValue: unknown = null) {
  const get = vi.fn().mockResolvedValue(cachedValue)
  const setex = vi.fn().mockResolvedValue('OK')
  const del = vi.fn().mockResolvedValue(1)
  return { get, setex, del }
}

describe('GET /api/bits/catalog', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  // Storage mock that returns a signed URL by adding ?token=signed to the path
  const storageMock = {
    from: (bucket: string) => ({
      createSignedUrl: async (path: string) => ({
        data: { signedUrl: `https://signed.example.com/${bucket}/${path}?token=signed` },
        error: null,
      }),
      createSignedUrls: async (paths: string[]) => ({
        data: paths.map((path) => ({ path, signedUrl: `https://signed.example.com/${bucket}/${path}?token=signed` })),
        error: null,
      }),
    }),
  }

  function makeSupabaseMock(bits: unknown[]) {
    const builder: Record<string, unknown> = {}
    const chain = () => builder
    builder.select = vi.fn(chain)
    builder.eq = vi.fn(chain)
    builder.order = vi.fn(chain)
    builder.overlaps = vi.fn(chain)
    builder.then = (resolve: (v: unknown) => void) => resolve({ data: bits, error: null })
    return { from: vi.fn(() => builder), storage: storageMock }
  }

  it('returns bits without requiring auth headers', async () => {
    const bits = [makeBitRow({ id: 'pub-bit' })]
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock(bits) }))

    const { GET } = await import('@/app/api/bits/catalog/route')
    const req = new Request('http://localhost/api/bits/catalog')
    const res = await GET(req as any)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.bits).toHaveLength(1)
    expect(body.bits[0].id).toBe('pub-bit')
  })

  it('returns signed URLs for model_path so private bucket bits load correctly', async () => {
    const bits = [makeBitRow({
      id: 'private-bit',
      model_path: 'https://proj.supabase.co/storage/v1/object/public/user-uploads/user_abc/model.glb',
      thumbnail_path: 'https://proj.supabase.co/storage/v1/object/public/thumbnails/thumb.png',
    })]
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock(bits) }))

    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog') as any)
    const body = await res.json()
    expect(body.bits[0].model_path).toContain('token=signed')
    expect(body.bits[0].thumbnail_path).toContain('token=signed')
  })

  it('returns empty array when no starter bits exist', async () => {
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([]) }))
    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog') as any)
    expect((await res.json()).bits).toEqual([])
  })

  it('returns 500 on DB error', async () => {
    const builder: Record<string, unknown> = {}
    const chain = () => builder
    builder.select = vi.fn(chain)
    builder.eq = vi.fn(chain)
    builder.order = vi.fn(chain)
    builder.overlaps = vi.fn(chain)
    builder.then = (resolve: (v: unknown) => void) => resolve({ data: null, error: { message: 'DB down' } })
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => ({ from: () => builder, storage: storageMock }) }))

    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog') as any)
    expect(res.status).toBe(500)
  })

  // ── Cache-Control header tests ─────────────────────────────────────────────

  it('includes Cache-Control header on a successful response', async () => {
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([makeBitRow()]) }))
    vi.doMock('@upstash/redis', () => ({ Redis: { fromEnv: () => makeRedisMock(null) } }))

    process.env.UPSTASH_REDIS_REST_URL = 'https://fake.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'fake-token'

    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog') as any)
    expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=3600, stale-while-revalidate=86400')

    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
  })

  it('includes Cache-Control header even when the bit list is empty', async () => {
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([]) }))
    vi.doMock('@upstash/redis', () => ({ Redis: { fromEnv: () => makeRedisMock(null) } }))

    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog') as any)
    expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=3600, stale-while-revalidate=86400')
  })

  // ── Redis cache tests ──────────────────────────────────────────────────────

  it('returns cached data from Redis without hitting the DB', async () => {
    const cachedBit = makeBitRow({ id: 'cached-bit', name: 'From Cache' })
    const redisMock = makeRedisMock({ bits: [cachedBit] })
    vi.doMock('@upstash/redis', () => ({ Redis: { fromEnv: () => redisMock } }))
    const getSupabaseAdmin = vi.fn()
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin }))

    process.env.UPSTASH_REDIS_REST_URL = 'https://fake.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'fake-token'

    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog') as any)
    const body = await res.json()

    expect(body.bits[0].id).toBe('cached-bit')
    expect(getSupabaseAdmin).not.toHaveBeenCalled()
    expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=3600, stale-while-revalidate=86400')

    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
  })

  it('stores result in Redis on cache miss', async () => {
    const redisMock = makeRedisMock(null)
    vi.doMock('@upstash/redis', () => ({ Redis: { fromEnv: () => redisMock } }))
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([makeBitRow({ id: 'new-bit' })]) }))

    process.env.UPSTASH_REDIS_REST_URL = 'https://fake.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'fake-token'

    const { GET } = await import('@/app/api/bits/catalog/route')
    await GET(new Request('http://localhost/api/bits/catalog') as any)

    expect(redisMock.setex).toHaveBeenCalledWith(
      'bits:catalog:v1',
      3600,
      expect.objectContaining({ bits: expect.arrayContaining([expect.objectContaining({ id: 'new-bit' })]) })
    )

    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
  })

  it('skips Redis cache for filtered requests (category param)', async () => {
    const redisMock = makeRedisMock({ bits: [makeBitRow({ id: 'should-not-be-returned' })] })
    vi.doMock('@upstash/redis', () => ({ Redis: { fromEnv: () => redisMock } }))
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([makeBitRow({ id: 'from-db' })]) }))

    process.env.UPSTASH_REDIS_REST_URL = 'https://fake.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'fake-token'

    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog?category=Head') as any)
    const body = await res.json()

    // Filtered requests bypass the cache and go to DB
    expect(redisMock.get).not.toHaveBeenCalled()
    expect(body.bits[0].id).toBe('from-db')

    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
  })

  it('skips Redis cache for filtered requests (tags param)', async () => {
    const redisMock = makeRedisMock({ bits: [makeBitRow({ id: 'stale-cache' })] })
    vi.doMock('@upstash/redis', () => ({ Redis: { fromEnv: () => redisMock } }))
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([makeBitRow({ id: 'from-db-tags' })]) }))

    process.env.UPSTASH_REDIS_REST_URL = 'https://fake.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'fake-token'

    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog?tags=sci-fi') as any)
    const body = await res.json()

    expect(redisMock.get).not.toHaveBeenCalled()
    expect(body.bits[0].id).toBe('from-db-tags')

    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
  })

  it('falls back to DB when Redis is unavailable (missing env vars)', async () => {
    // Ensure env vars are absent
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN

    const redisMock = makeRedisMock(null)
    vi.doMock('@upstash/redis', () => ({ Redis: { fromEnv: () => redisMock } }))
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([makeBitRow({ id: 'db-fallback' })]) }))

    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog') as any)
    const body = await res.json()

    expect(redisMock.get).not.toHaveBeenCalled()
    expect(body.bits[0].id).toBe('db-fallback')
  })

  it('falls back to DB when Redis.get throws', async () => {
    const redisMock = {
      get: vi.fn().mockRejectedValue(new Error('Redis connection error')),
      setex: vi.fn().mockResolvedValue('OK'),
      del: vi.fn().mockResolvedValue(1),
    }
    vi.doMock('@upstash/redis', () => ({ Redis: { fromEnv: () => redisMock } }))
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([makeBitRow({ id: 'fallback-on-error' })]) }))

    process.env.UPSTASH_REDIS_REST_URL = 'https://fake.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'fake-token'

    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog') as any)
    const body = await res.json()

    expect(body.bits[0].id).toBe('fallback-on-error')

    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
  })

  // ── CDN path (local /public file) tests ────────────────────────────────────
  // Uses a real committed UUID so fs.existsSync finds the actual file on disk.
  // Fake IDs (no .glb on disk) naturally exercise the signed-URL fallback.
  const REAL_CDN_BIT_ID = 'ad8b2dc9-c0e4-4837-8a4b-2c14c0f806ca'

  it('returns /models/bits/catalog/<id>.glb when local GLB file exists', async () => {
    vi.doMock('@/lib/supabase', () => ({
      getSupabaseAdmin: () => makeSupabaseMock([
        makeBitRow({
          id: REAL_CDN_BIT_ID,
          model_path: 'https://proj.supabase.co/storage/v1/object/public/user-uploads/user_abc/model.glb',
          thumbnail_path: null,
        }),
      ]),
    }))

    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog') as any)
    const body = await res.json()
    expect(body.bits[0].model_path).toBe(`/models/bits/catalog/${REAL_CDN_BIT_ID}.glb`)
  })

  it('does not call createSignedUrl for model_path when local GLB file exists', async () => {
    const createSignedUrl = vi.fn().mockResolvedValue({
      data: { signedUrl: 'https://signed.url?token=signed' }, error: null,
    })
    vi.doMock('@/lib/supabase', () => ({
      getSupabaseAdmin: () => {
        const builder: Record<string, unknown> = {}
        const chain = () => builder
        builder.select = vi.fn(chain); builder.eq = vi.fn(chain)
        builder.order = vi.fn(chain); builder.overlaps = vi.fn(chain)
        builder.then = (resolve: (v: unknown) => void) => resolve({
          data: [makeBitRow({
            id: REAL_CDN_BIT_ID,
            model_path: 'https://proj.supabase.co/storage/v1/object/public/user-uploads/user_abc/model.glb',
            thumbnail_path: null,
          })],
          error: null,
        })
        return { from: vi.fn(() => builder), storage: { from: () => ({ createSignedUrl }) } }
      },
    }))

    const { GET } = await import('@/app/api/bits/catalog/route')
    await GET(new Request('http://localhost/api/bits/catalog') as any)
    expect(createSignedUrl).not.toHaveBeenCalled()
  })

  it('falls back to signed URL for model_path when local GLB file is absent', async () => {
    vi.doMock('@/lib/supabase', () => ({
      getSupabaseAdmin: () => makeSupabaseMock([
        makeBitRow({
          id: 'nonexistent-bit-id-no-file',
          model_path: 'https://proj.supabase.co/storage/v1/object/public/user-uploads/user_abc/model.glb',
        }),
      ]),
    }))

    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog') as any)
    const body = await res.json()
    expect(body.bits[0].model_path).toContain('token=signed')
  })

  it('still signs thumbnail_path even when model uses CDN path', async () => {
    vi.doMock('@/lib/supabase', () => ({
      getSupabaseAdmin: () => makeSupabaseMock([
        makeBitRow({
          id: REAL_CDN_BIT_ID,
          model_path: 'https://proj.supabase.co/storage/v1/object/public/user-uploads/user_abc/model.glb',
          thumbnail_path: 'https://proj.supabase.co/storage/v1/object/public/thumbnails/thumb.png',
        }),
      ]),
    }))

    const { GET } = await import('@/app/api/bits/catalog/route')
    const res = await GET(new Request('http://localhost/api/bits/catalog') as any)
    const body = await res.json()
    expect(body.bits[0].model_path).toBe(`/models/bits/catalog/${REAL_CDN_BIT_ID}.glb`)
    expect(body.bits[0].thumbnail_path).toContain('token=signed')
  })

  // ── Query filter tests ──────────────────────────────────────────────────────

  it('applies category filter to the DB query', async () => {
    const eqCalls: Array<[string, unknown]> = []
    vi.doMock('@/lib/supabase', () => ({
      getSupabaseAdmin: () => {
        const builder: Record<string, unknown> = {}
        const chain = () => builder
        builder.select = vi.fn(chain)
        builder.eq = vi.fn((col: string, val: unknown) => { eqCalls.push([col, val]); return builder })
        builder.order = vi.fn(chain); builder.overlaps = vi.fn(chain)
        builder.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null })
        return { from: vi.fn(() => builder), storage: storageMock }
      },
    }))

    const { GET } = await import('@/app/api/bits/catalog/route')
    await GET(new Request('http://localhost/api/bits/catalog?category=Head') as any)
    expect(eqCalls).toContainEqual(['category', 'Head'])
  })

  it('applies tags filter to the DB query', async () => {
    const overlapsCalls: Array<[string, unknown]> = []
    vi.doMock('@/lib/supabase', () => ({
      getSupabaseAdmin: () => {
        const builder: Record<string, unknown> = {}
        const chain = () => builder
        builder.select = vi.fn(chain); builder.eq = vi.fn(chain); builder.order = vi.fn(chain)
        builder.overlaps = vi.fn((col: string, val: unknown) => { overlapsCalls.push([col, val]); return builder })
        builder.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null })
        return { from: vi.fn(() => builder), storage: storageMock }
      },
    }))

    const { GET } = await import('@/app/api/bits/catalog/route')
    await GET(new Request('http://localhost/api/bits/catalog?tags=sci-fi,armor') as any)
    expect(overlapsCalls).toContainEqual(['tags', ['sci-fi', 'armor']])
  })
})

// ---------------------------------------------------------------------------
// 7. /api/user-bits — auth required, excludes is_starter bits, tier-agnostic
// ---------------------------------------------------------------------------

describe('GET /api/user-bits', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  function makeSupabaseMock(bits: unknown[]) {
    const builder: Record<string, unknown> = {}
    const chain = () => builder
    builder.select = vi.fn(chain)
    builder.eq = vi.fn(chain)
    builder.order = vi.fn(chain)
    builder.then = (resolve: (v: unknown) => void) => resolve({ data: bits, error: null })
    // Storage mock (no signed URLs needed for these tests)
    const storageMock = { from: () => ({
      createSignedUrl: async () => ({ data: { signedUrl: 'https://signed.url' }, error: null }),
      createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: 'https://signed.url' })), error: null }),
    }) }
    return { from: vi.fn(() => builder), storage: storageMock }
  }

  async function callUserBits(userId: string | null) {
    vi.doMock('@/lib/apiAuth', () => ({
      getAuthenticatedUserId: vi.fn().mockResolvedValue(userId),
    }))
    const { GET } = await import('@/app/api/user-bits/route')
    return GET(new Request('http://localhost/api/user-bits') as any)
  }

  it('returns 401 for unauthenticated requests', async () => {
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([]) }))
    const res = await callUserBits(null)
    expect(res.status).toBe(401)
  })

  it('returns bits for authenticated user (free tier)', async () => {
    const userBit = { id: 'my-bit', name: 'My Bit', model_path: '/m.glb', thumbnail_path: null, category: 'details', tags: [], is_starter: false, is_approved: true, description: '', upload_date: new Date().toISOString(), user_id: 'user_free' }
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([userBit]) }))
    const res = await callUserBits('user_free')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.bits).toHaveLength(1)
    expect(body.bits[0].id).toBe('my-bit')
  })

  it('returns the same bits for a beta user as for a free user', async () => {
    const userBit = { id: 'beta-bit', name: 'Beta Bit', model_path: '/b.glb', thumbnail_path: null, category: 'details', tags: [], is_starter: false, is_approved: true, description: '', upload_date: new Date().toISOString(), user_id: 'user_beta' }
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([userBit]) }))
    const res = await callUserBits('user_beta')
    expect(res.status).toBe(200)
    expect((await res.json()).bits).toHaveLength(1)
  })

  it('returns the same bits for a pro user as for a free user', async () => {
    const userBit = { id: 'pro-bit', name: 'Pro Bit', model_path: '/p.glb', thumbnail_path: null, category: 'details', tags: [], is_starter: false, is_approved: true, description: '', upload_date: new Date().toISOString(), user_id: 'user_pro' }
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([userBit]) }))
    const res = await callUserBits('user_pro')
    expect(res.status).toBe(200)
    expect((await res.json()).bits).toHaveLength(1)
  })

  it('the DB query filters is_starter=false — admin starter bits never appear in My Uploads', async () => {
    // Even if the DB returned a starter bit (shouldn't happen due to query filter),
    // verify the query builder received the is_starter=false filter.
    const builder: Record<string, unknown> = {}
    const eqCalls: Array<[string, unknown]> = []
    const chain = () => builder
    builder.select = vi.fn(chain)
    builder.eq = vi.fn((col: string, val: unknown) => { eqCalls.push([col, val]); return builder })
    builder.order = vi.fn(chain)
    builder.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null })
    const storageMock = { from: () => ({
      createSignedUrl: async () => ({ data: { signedUrl: 'https://signed.url' }, error: null }),
      createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: 'https://signed.url' })), error: null }),
    }) }
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => ({ from: vi.fn(() => builder), storage: storageMock }) }))
    vi.doMock('@/lib/apiAuth', () => ({ getAuthenticatedUserId: vi.fn().mockResolvedValue('user_abc') }))

    const { GET } = await import('@/app/api/user-bits/route')
    await GET(new Request('http://localhost/api/user-bits') as any)

    expect(eqCalls).toContainEqual(['is_starter', false])
  })

  it('returns empty array when user has no uploaded bits', async () => {
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdmin: () => makeSupabaseMock([]) }))
    const res = await callUserBits('user_empty')
    expect(res.status).toBe(200)
    expect((await res.json()).bits).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// 8. /api/avatars — auth required, returns user's avatars regardless of tier
// ---------------------------------------------------------------------------

describe('GET /api/avatars', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  function makeSupabaseMock(avatars: unknown[]) {
    const builder: Record<string, unknown> = {}
    const chain = () => builder
    builder.select = vi.fn(chain)
    builder.eq = vi.fn(chain)
    builder.order = vi.fn(chain)
    builder.then = (resolve: (v: unknown) => void) => resolve({ data: avatars, error: null })
    return { from: vi.fn(() => builder) }
  }

  async function callAvatars(userId: string | null) {
    vi.doMock('@/lib/apiAuth', () => ({
      getAuthenticatedUserId: vi.fn().mockResolvedValue(userId),
    }))
    const { GET } = await import('@/app/api/avatars/route')
    return GET(new Request('http://localhost/api/avatars') as any)
  }

  it('returns 401 for unauthenticated requests', async () => {
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdminAny: () => makeSupabaseMock([]) }))
    const res = await callAvatars(null)
    expect(res.status).toBe(401)
  })

  it('returns seeded starter avatar for a beta user', async () => {
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdminAny: () => makeSupabaseMock([makeAvatarRow({ user_id: 'user_beta', name: 'Starter Avatar' })]) }))
    const res = await callAvatars('user_beta')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.avatars).toHaveLength(1)
    expect(body.avatars[0].name).toBe('Starter Avatar')
  })

  it('returns avatars for a free user', async () => {
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdminAny: () => makeSupabaseMock([makeAvatarRow({ user_id: 'user_free' })]) }))
    const res = await callAvatars('user_free')
    expect(res.status).toBe(200)
    expect((await res.json()).avatars).toHaveLength(1)
  })

  it('returns avatars for a pro user', async () => {
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdminAny: () => makeSupabaseMock([makeAvatarRow({ user_id: 'user_pro' }), makeAvatarRow({ id: 'av2', user_id: 'user_pro', name: 'Second' })]) }))
    const res = await callAvatars('user_pro')
    expect(res.status).toBe(200)
    expect((await res.json()).avatars).toHaveLength(2)
  })

  it('returns empty array when user has no avatars', async () => {
    vi.doMock('@/lib/supabase', () => ({ getSupabaseAdminAny: () => makeSupabaseMock([]) }))
    const res = await callAvatars('user_new')
    expect(res.status).toBe(200)
    expect((await res.json()).avatars).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// 9. PATCH /api/admin/starter-bits/[id] — cache invalidation
// ---------------------------------------------------------------------------

describe('PATCH /api/admin/starter-bits/[id] cache invalidation', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  function makeAdminSupabaseMock(returnData: unknown) {
    const builder: Record<string, unknown> = {}
    const chain = () => builder
    builder.update = vi.fn(chain)
    builder.eq = vi.fn(chain)
    builder.select = vi.fn(chain)
    builder.single = vi.fn().mockResolvedValue({ data: returnData, error: null })
    return { from: vi.fn(() => builder) }
  }

  it('calls Redis.del with the catalog cache key after a successful PATCH', async () => {
    const redisMock = makeRedisMock(null)
    vi.doMock('@upstash/redis', () => ({ Redis: { fromEnv: () => redisMock } }))
    vi.doMock('@/lib/adminAuth', () => ({
      requireAdminAuth: vi.fn().mockResolvedValue({ userId: 'admin_user' }),
    }))
    vi.doMock('@/lib/supabase', () => ({
      getSupabaseAdmin: () => makeAdminSupabaseMock({
        id: 'bit-1', name: 'Updated Bit', description: null,
        category: 'details', tags: [], is_public: true, is_starter: true, display_order: 0,
      }),
    }))

    process.env.UPSTASH_REDIS_REST_URL = 'https://fake.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'fake-token'

    const { PATCH } = await import('@/app/api/admin/starter-bits/[id]/route')
    const req = new Request('http://localhost/api/admin/starter-bits/bit-1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Updated Bit' }),
    })
    const res = await PATCH(req as any, { params: Promise.resolve({ id: 'bit-1' }) })

    expect(res.status).toBe(200)
    expect(redisMock.del).toHaveBeenCalledWith('bits:catalog:v1')

    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
  })

  it('skips cache invalidation gracefully when Redis env vars are absent', async () => {
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN

    const redisMock = makeRedisMock(null)
    vi.doMock('@upstash/redis', () => ({ Redis: { fromEnv: () => redisMock } }))
    vi.doMock('@/lib/adminAuth', () => ({
      requireAdminAuth: vi.fn().mockResolvedValue({ userId: 'admin_user' }),
    }))
    vi.doMock('@/lib/supabase', () => ({
      getSupabaseAdmin: () => makeAdminSupabaseMock({
        id: 'bit-2', name: 'Some Bit', description: null,
        category: 'details', tags: [], is_public: true, is_starter: false, display_order: 1,
      }),
    }))

    const { PATCH } = await import('@/app/api/admin/starter-bits/[id]/route')
    const req = new Request('http://localhost/api/admin/starter-bits/bit-2', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Some Bit' }),
    })
    const res = await PATCH(req as any, { params: Promise.resolve({ id: 'bit-2' }) })

    expect(res.status).toBe(200)
    // Redis.del should NOT have been called — no env vars
    expect(redisMock.del).not.toHaveBeenCalled()
  })

  it('still returns 200 even if Redis.del throws', async () => {
    const redisMock = {
      get: vi.fn().mockResolvedValue(null),
      setex: vi.fn().mockResolvedValue('OK'),
      del: vi.fn().mockRejectedValue(new Error('Redis down')),
    }
    vi.doMock('@upstash/redis', () => ({ Redis: { fromEnv: () => redisMock } }))
    vi.doMock('@/lib/adminAuth', () => ({
      requireAdminAuth: vi.fn().mockResolvedValue({ userId: 'admin_user' }),
    }))
    vi.doMock('@/lib/supabase', () => ({
      getSupabaseAdmin: () => makeAdminSupabaseMock({
        id: 'bit-3', name: 'Robust Bit', description: null,
        category: 'details', tags: [], is_public: true, is_starter: true, display_order: 0,
      }),
    }))

    process.env.UPSTASH_REDIS_REST_URL = 'https://fake.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'fake-token'

    const { PATCH } = await import('@/app/api/admin/starter-bits/[id]/route')
    const req = new Request('http://localhost/api/admin/starter-bits/bit-3', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Robust Bit' }),
    })
    const res = await PATCH(req as any, { params: Promise.resolve({ id: 'bit-3' }) })

    expect(res.status).toBe(200)

    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
  })
})
