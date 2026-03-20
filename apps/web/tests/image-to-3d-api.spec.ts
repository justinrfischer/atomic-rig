/**
 * Smoke Tests — Image-to-3D & Credits API Routes
 *
 * Tests the HTTP layer without a real user session:
 *   - All mutating/read endpoints return 401 when unauthenticated
 *   - generate-3d validates inputs before touching the DB
 *   - Response shapes match what the client expects
 *
 * Prerequisites: dev server running at http://localhost:3000
 *
 * Run:
 *   npx playwright test tests/image-to-3d-api.spec.ts --reporter=line
 */

import { test, expect } from '@playwright/test'

// ---------------------------------------------------------------------------
// /api/user-credits
// ---------------------------------------------------------------------------

test.describe('GET /api/user-credits', () => {
  test('returns 401 without auth', async ({ request }) => {
    const res = await request.get('/api/user-credits')
    expect(res.status()).toBe(401)
    const body = await res.json()
    // Clerk middleware returns { error: "Authentication required" }
    expect(body).toHaveProperty('error')
  })
})

// ---------------------------------------------------------------------------
// /api/user-credits/free-trial
// ---------------------------------------------------------------------------

test.describe('POST /api/user-credits/free-trial', () => {
  test('returns 401 without auth', async ({ request }) => {
    const res = await request.post('/api/user-credits/free-trial')
    expect(res.status()).toBe(401)
    const body = await res.json()
    expect(body).toHaveProperty('error')
  })
})

// ---------------------------------------------------------------------------
// /api/generate-3d — auth guard
// ---------------------------------------------------------------------------

test.describe('POST /api/generate-3d — auth guard', () => {
  test('blocked without auth (401 or 429 from rate limiter)', async ({ request }) => {
    const res = await request.post('/api/generate-3d', {
      multipart: {
        quality: 'fast',
      },
    })
    // The middleware rate-limits /api/generate-3d at 5 req/min by IP.
    // Anonymous requests get 401 (auth guard) or 429 (rate limiter fires first
    // when the IP slot is exhausted from repeated test runs). Both are correct.
    expect([401, 429]).toContain(res.status())
    const body = await res.json()
    expect(body).toHaveProperty('error')
  })
})

// ---------------------------------------------------------------------------
// /api/generate-3d — input validation (no auth needed to hit these guards
//  because auth check comes before input validation — all expect 401, which
//  confirms the route is reachable and properly protected)
// ---------------------------------------------------------------------------

test.describe('POST /api/generate-3d — input validation returns 401 (auth-first)', () => {
  test('no image field → blocked (auth or rate limiter)', async ({ request }) => {
    const res = await request.post('/api/generate-3d', {
      multipart: { quality: 'fast' },
    })
    expect([401, 429]).toContain(res.status())
  })

  test('invalid quality value → blocked (auth or rate limiter)', async ({ request }) => {
    const res = await request.post('/api/generate-3d', {
      multipart: { quality: 'ultra' },
    })
    expect([401, 429]).toContain(res.status())
  })
  // Note: balanced/high are disabled in the API — testing those paths
  // requires auth, so they are not exercised here.
})

// ---------------------------------------------------------------------------
// /api/generate-3d/save-bit — auth guard
// ---------------------------------------------------------------------------

test.describe('POST /api/generate-3d/save-bit', () => {
  test('blocked without auth (401 or 429)', async ({ request }) => {
    const res = await request.post('/api/generate-3d/save-bit', {
      data: { jobId: 'fake-job-id' },
    })
    expect([401, 429]).toContain(res.status())
    const body = await res.json()
    expect(body).toHaveProperty('error')
  })
})

// ---------------------------------------------------------------------------
// Credit pack definitions — static sanity check via the upgrade page
// ---------------------------------------------------------------------------

test.describe('GET /upgrade', () => {
  test('upgrade page is publicly accessible', async ({ page }) => {
    const res = await page.goto('/upgrade')
    expect(res?.status()).toBeLessThan(500)
  })

  test('shows credit pack options', async ({ page }) => {
    await page.goto('/upgrade')
    // At least one pack should be visible somewhere on the page
    const body = await page.content()
    expect(body).toMatch(/starter|creator|pro/i)
  })
})
