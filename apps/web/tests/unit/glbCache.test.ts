/**
 * Unit tests for lib/glbCache.ts
 *
 * Verifies deduplication, FIFO eviction, explicit eviction, error eviction,
 * and cache key normalisation (query-string stripping).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock @sentry/nextjs before importing the module under test
vi.mock('@sentry/nextjs', () => ({
  addBreadcrumb: vi.fn(),
}))

import { fetchGlbCached, evictGlbCache, _clearGlbCacheForTests } from '@/lib/glbCache'
import * as Sentry from '@sentry/nextjs'

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeFetchMock(buf: ArrayBuffer = new ArrayBuffer(8)) {
  return vi.fn().mockResolvedValue({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(buf) })
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('fetchGlbCached', () => {
  beforeEach(() => {
    _clearGlbCacheForTests()
    vi.restoreAllMocks()
  })

  it('fetches a URL once and returns the same ArrayBuffer on repeat calls', async () => {
    const buf = new ArrayBuffer(16)
    const fetchMock = makeFetchMock(buf)
    vi.stubGlobal('fetch', fetchMock)

    const p1 = fetchGlbCached('https://cdn.test/model.glb')
    const p2 = fetchGlbCached('https://cdn.test/model.glb')

    // Both calls return the same promise instance
    expect(p1).toBe(p2)

    const result = await p1
    expect(result).toBe(buf)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('strips query strings so signed-URL rotations still hit the cache', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)

    const p1 = fetchGlbCached('https://cdn.test/model.glb?token=aaa')
    const p2 = fetchGlbCached('https://cdn.test/model.glb?token=bbb')

    expect(p1).toBe(p2)
    await p1
    expect(fetchMock).toHaveBeenCalledTimes(1)
    // fetch is called with the original URL (including query string) on first call
    expect(fetchMock).toHaveBeenCalledWith('https://cdn.test/model.glb?token=aaa')
  })

  it('emits a MISS breadcrumb on first fetch and a HIT breadcrumb on repeat', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    const addBreadcrumb = vi.mocked(Sentry.addBreadcrumb)

    await fetchGlbCached('https://cdn.test/a.glb')
    await fetchGlbCached('https://cdn.test/a.glb')

    const messages = addBreadcrumb.mock.calls.map((c) => c[0].message as string)
    expect(messages.some((m) => m.startsWith('MISS'))).toBe(true)
    expect(messages.some((m) => m.startsWith('HIT'))).toBe(true)
  })

  it('evicts the oldest entry when the cache reaches MAX_ENTRIES (50)', async () => {
    // Fill the cache to capacity
    for (let i = 0; i < 50; i++) {
      const fetchMock = makeFetchMock()
      vi.stubGlobal('fetch', fetchMock)
      await fetchGlbCached(`https://cdn.test/model-${i}.glb`)
    }

    // Entry 0 (oldest) should now be evicted when we add entry 50
    const newFetchMock = makeFetchMock()
    vi.stubGlobal('fetch', newFetchMock)
    await fetchGlbCached('https://cdn.test/model-50.glb')

    // Adding entry 50 should have triggered eviction of entry 0.
    // Re-fetching entry 0 must issue a new network request.
    const refetchMock = makeFetchMock()
    vi.stubGlobal('fetch', refetchMock)
    await fetchGlbCached('https://cdn.test/model-0.glb')
    expect(refetchMock).toHaveBeenCalledTimes(1)
  })

  it('removes a failed promise so the next call can retry', async () => {
    const failMock = vi.fn().mockResolvedValue({ ok: false, status: 500 })
    vi.stubGlobal('fetch', failMock)

    await expect(fetchGlbCached('https://cdn.test/bad.glb')).rejects.toThrow('HTTP 500')

    // After failure, a new fetch should be issued
    const successMock = makeFetchMock()
    vi.stubGlobal('fetch', successMock)
    await fetchGlbCached('https://cdn.test/bad.glb')
    expect(successMock).toHaveBeenCalledTimes(1)
  })
})

describe('evictGlbCache', () => {
  beforeEach(() => {
    _clearGlbCacheForTests()
    vi.restoreAllMocks()
  })

  it('removes the cached entry so the next call fetches fresh bytes', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)

    await fetchGlbCached('https://cdn.test/bit.glb')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    evictGlbCache('https://cdn.test/bit.glb')

    const fetchMock2 = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock2)
    await fetchGlbCached('https://cdn.test/bit.glb')
    expect(fetchMock2).toHaveBeenCalledTimes(1)
  })

  it('evicts by base path regardless of query string variant used', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)

    await fetchGlbCached('https://cdn.test/bit.glb?token=abc')
    // Evict using a different query string — should still clear the base-path entry
    evictGlbCache('https://cdn.test/bit.glb?token=xyz')

    const fetchMock2 = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock2)
    await fetchGlbCached('https://cdn.test/bit.glb?token=abc')
    expect(fetchMock2).toHaveBeenCalledTimes(1)
  })
})
