/**
 * Tests for GET /api/bit-collections/[id] access control.
 *
 * Access model:
 *   - Any authenticated user can read any collection (applying is always open).
 *   - Starter collections (is_starter=true) are readable without auth (mirrors /catalog).
 *   - Unauthenticated callers get 401 for non-starter collections.
 *   - Purchase/ownership gates live at save/export time, not here.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/bit-collections/[id]/route'

// ── Supabase admin mock ─────────────────────────────────────────────────────
const mockSingle = vi.fn()
const mockFrom = vi.fn(() => ({
  select: () => ({ eq: () => ({ single: mockSingle }) }),
}))

vi.mock('@/lib/supabase', () => ({
  getSupabaseAdmin: () => ({ from: mockFrom }),
}))

// ── Auth mock ───────────────────────────────────────────────────────────────
vi.mock('@/lib/apiAuth', () => ({
  getAuthenticatedUserId: vi.fn(),
}))

import { getAuthenticatedUserId } from '@/lib/apiAuth'
const mockGetAuth = getAuthenticatedUserId as ReturnType<typeof vi.fn>

// ── Helpers ─────────────────────────────────────────────────────────────────
function makeRequest(id: string) {
  return new NextRequest(`http://localhost/api/bit-collections/${id}`)
}

function makeParams(id: string) {
  return { params: Promise.resolve({ id }) }
}

function makeCollection(overrides: object = {}) {
  return {
    id: 'coll-1',
    user_id: 'owner-user',
    is_starter: false,
    name: 'Test Collection',
    data: { bits: [] },
    ...overrides,
  }
}

// ── Tests ────────────────────────────────────────────────────────────────────
describe('GET /api/bit-collections/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSingle.mockResolvedValue({ data: makeCollection(), error: null })
  })

  it('allows the collection owner to read their own collection', async () => {
    mockGetAuth.mockResolvedValue('owner-user')

    const res = await GET(makeRequest('coll-1'), makeParams('coll-1'))

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.collection).toBeDefined()
  })

  it('allows any authenticated user to read a collection they do not own', async () => {
    mockGetAuth.mockResolvedValue('some-other-user')

    const res = await GET(makeRequest('coll-1'), makeParams('coll-1'))

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.collection).toBeDefined()
  })

  it('allows any authenticated user to read a starter collection', async () => {
    mockGetAuth.mockResolvedValue('random-user')
    mockSingle.mockResolvedValue({
      data: makeCollection({ user_id: 'admin-user', is_starter: true }),
      error: null,
    })

    const res = await GET(makeRequest('coll-1'), makeParams('coll-1'))

    expect(res.status).toBe(200)
  })

  it('allows unauthenticated callers to read a starter collection', async () => {
    mockGetAuth.mockResolvedValue(null)
    mockSingle.mockResolvedValue({
      data: makeCollection({ user_id: 'admin-user', is_starter: true }),
      error: null,
    })

    const res = await GET(makeRequest('coll-1'), makeParams('coll-1'))

    expect(res.status).toBe(200)
  })

  it('returns 401 for unauthenticated callers on a non-starter collection', async () => {
    mockGetAuth.mockResolvedValue(null)

    const res = await GET(makeRequest('coll-1'), makeParams('coll-1'))

    expect(res.status).toBe(401)
  })

  it('returns 404 when the collection does not exist', async () => {
    mockGetAuth.mockResolvedValue('some-user')
    mockSingle.mockResolvedValue({ data: null, error: { message: 'not found' } })

    const res = await GET(makeRequest('missing'), makeParams('missing'))

    expect(res.status).toBe(404)
  })
})
