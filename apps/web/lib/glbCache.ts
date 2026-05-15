/**
 * GLB ArrayBuffer Cache
 *
 * Deduplicates GLB fetches across editor components (MaterialEditor,
 * BitEditorModal) and thumbnail generation. Each unique GLB is downloaded
 * at most once per session regardless of how many times different panels
 * open the same bit.
 *
 * Cache key: base URL with query string stripped — stable across Supabase
 * signed-URL rotation (7-day expiry reissues a new query string but the
 * same base path).
 *
 * Eviction:
 *  - FIFO when the entry count reaches MAX_ENTRIES (oldest inserted, first
 *    removed). Prevents unbounded memory growth for users with large catalogs.
 *  - `evictGlbCache(url)` for explicit removal — call after saving a bit so
 *    the next open re-fetches the freshly-baked bytes.
 *  - Failed fetches are removed immediately so the caller can retry.
 */

import * as Sentry from '@sentry/nextjs'

const MAX_ENTRIES = 50

const _cache = new Map<string, Promise<ArrayBuffer>>()

function cacheKey(url: string): string {
  return url.split('?')[0]
}

/**
 * Fetch a GLB as an ArrayBuffer, deduplicating concurrent and repeat requests
 * to the same base URL.
 */
export function fetchGlbCached(url: string): Promise<ArrayBuffer> {
  const key = cacheKey(url)

  if (_cache.has(key)) {
    Sentry.addBreadcrumb({
      category: 'glbCache',
      message: `HIT ${key}`,
      level: 'info',
    })
    return _cache.get(key)!
  }

  Sentry.addBreadcrumb({
    category: 'glbCache',
    message: `MISS ${key}`,
    level: 'info',
  })

  // FIFO eviction: remove oldest entry when at capacity
  if (_cache.size >= MAX_ENTRIES) {
    const oldestKey = _cache.keys().next().value
    if (oldestKey !== undefined) _cache.delete(oldestKey)
  }

  const promise = fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`GLB fetch failed: HTTP ${r.status}`)
      return r.arrayBuffer()
    })
    .catch((err) => {
      // Remove from cache so the next call can retry
      _cache.delete(key)
      throw err
    })

  _cache.set(key, promise)
  return promise
}

/**
 * Explicitly remove a URL from the cache. Call this after saving/updating a
 * bit so the next open reads the freshly-baked GLB rather than the stale
 * cached bytes.
 */
export function evictGlbCache(url: string): void {
  _cache.delete(cacheKey(url))
}

/** Exposed for testing only — clears all entries. */
export function _clearGlbCacheForTests(): void {
  _cache.clear()
}
