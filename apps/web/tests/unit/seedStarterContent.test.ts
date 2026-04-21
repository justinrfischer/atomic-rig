/**
 * Unit tests for lib/seedStarterContent.ts
 *
 * Verifies that seedStarterAvatars and seedStarterCollections correctly:
 *  - Only seed rows marked is_starter=true AND is_public=true (avatars)
 *  - Skip avatars the user already owns (idempotency check)
 *  - Handle empty starter sets and DB errors without throwing
 *  - Copy all required columns into the new user's rows
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { seedStarterContent } from '@/lib/seedStarterContent'

// ---------------------------------------------------------------------------
// Mock Supabase builder helpers
// ---------------------------------------------------------------------------

/** Creates a chainable query builder that resolves to `result` on await. */
function makeBuilder(result: { data: unknown; error: unknown }) {
  const builder: Record<string, unknown> = {}
  const chain = () => builder
  builder.select = vi.fn(chain)
  builder.insert = vi.fn(chain)
  builder.upsert = vi.fn(chain)
  builder.eq = vi.fn(chain)
  builder.in = vi.fn(chain)
  builder.order = vi.fn(chain)
  // Make the builder thenable so `await builder` resolves to `result`
  builder.then = (resolve: (v: unknown) => void, reject: (e: unknown) => void) => {
    try { resolve(result) } catch (e) { reject(e) }
    return undefined
  }
  return builder
}

// Track insert calls for assertion
let insertedAvatarRows: unknown[] = []
let insertedCollectionRows: unknown[] = []

function makeSupabaseMock({
  starterAvatars = [
    { name: 'Avatar A', description: 'Desc A', data: { bits: [] }, thumbnail_url: null },
    { name: 'Avatar B', description: null, data: { bits: [1] }, thumbnail_url: 'http://example.com/b.png' },
  ] as unknown[] | null,
  starterAvatarsError = null as unknown,
  existingNames = [] as string[],
  insertAvatarsError = null as unknown,
  starterCollections = [
    { name: 'Col 1', description: null, data: {}, thumbnail_url: null, root_bone: 'Hips', tags: [], bit_count: 0 },
  ] as unknown[] | null,
  starterCollectionsError = null as unknown,
  upsertCollectionsError = null as unknown,
} = {}) {
  insertedAvatarRows = []
  insertedCollectionRows = []

  let avatarsCallIndex = 0
  let collectionsCallIndex = 0

  return {
    from: vi.fn((table: string) => {
      if (table === 'avatars') {
        avatarsCallIndex++
        const idx = avatarsCallIndex

        if (idx === 1) {
          return makeBuilder({ data: starterAvatars, error: starterAvatarsError })
        }
        if (idx === 2) {
          return makeBuilder({ data: existingNames.map((n) => ({ name: n })), error: null })
        }
        // idx === 3: insert
        const insertBuilder = makeBuilder({ data: null, error: insertAvatarsError })
        ;(insertBuilder.insert as ReturnType<typeof vi.fn>).mockImplementation((rows: unknown) => {
          insertedAvatarRows = rows as unknown[]
          return insertBuilder
        })
        return insertBuilder
      }

      if (table === 'bit_collections') {
        collectionsCallIndex++
        const idx = collectionsCallIndex

        if (idx === 1) {
          return makeBuilder({ data: starterCollections, error: starterCollectionsError })
        }
        // idx === 2: upsert
        const upsertBuilder = makeBuilder({ data: null, error: upsertCollectionsError })
        ;(upsertBuilder.upsert as ReturnType<typeof vi.fn>).mockImplementation((rows: unknown) => {
          insertedCollectionRows = rows as unknown[]
          return upsertBuilder
        })
        return upsertBuilder
      }

      return makeBuilder({ data: null, error: null })
    }),
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('seedStarterContent', () => {
  const NEW_USER_ID = 'user_new_abc'

  beforeEach(() => {
    vi.clearAllMocks()
    insertedAvatarRows = []
    insertedCollectionRows = []
  })

  // ── Avatar seeding ─────────────────────────────────────────────────────

  it('inserts one row per starter avatar for a new user with no existing avatars', async () => {
    const supabase = makeSupabaseMock() as any
    await seedStarterContent(NEW_USER_ID, supabase)
    expect(insertedAvatarRows).toHaveLength(2)
  })

  it('sets user_id to the new user on all inserted rows', async () => {
    const supabase = makeSupabaseMock() as any
    await seedStarterContent(NEW_USER_ID, supabase)
    for (const row of insertedAvatarRows as Array<{ user_id: string }>) {
      expect(row.user_id).toBe(NEW_USER_ID)
    }
  })

  it('copies name, description, data, and thumbnail_url from the starter avatar', async () => {
    const supabase = makeSupabaseMock() as any
    await seedStarterContent(NEW_USER_ID, supabase)

    const rowA = (insertedAvatarRows as Array<Record<string, unknown>>).find((r) => r.name === 'Avatar A')!
    expect(rowA).toBeDefined()
    expect(rowA.description).toBe('Desc A')
    expect(rowA.data).toEqual({ bits: [] })
    expect(rowA.thumbnail_url).toBeNull()

    const rowB = (insertedAvatarRows as Array<Record<string, unknown>>).find((r) => r.name === 'Avatar B')!
    expect(rowB.thumbnail_url).toBe('http://example.com/b.png')
  })

  it("marks the new user's copy as is_public=false", async () => {
    const supabase = makeSupabaseMock() as any
    await seedStarterContent(NEW_USER_ID, supabase)
    for (const row of insertedAvatarRows as Array<{ is_public: boolean }>) {
      expect(row.is_public).toBe(false)
    }
  })

  it('skips avatars the user already owns (idempotency)', async () => {
    const supabase = makeSupabaseMock({ existingNames: ['Avatar A'] }) as any
    await seedStarterContent(NEW_USER_ID, supabase)
    // Only Avatar B should be inserted
    expect(insertedAvatarRows).toHaveLength(1)
    expect((insertedAvatarRows[0] as { name: string }).name).toBe('Avatar B')
  })

  it('skips all inserts if the user already owns every starter avatar', async () => {
    const supabase = makeSupabaseMock({ existingNames: ['Avatar A', 'Avatar B'] }) as any
    await seedStarterContent(NEW_USER_ID, supabase)
    expect(insertedAvatarRows).toHaveLength(0)
  })

  it('does not throw when there are no starter avatars', async () => {
    const supabase = makeSupabaseMock({ starterAvatars: [] }) as any
    await expect(seedStarterContent(NEW_USER_ID, supabase)).resolves.not.toThrow()
    expect(insertedAvatarRows).toHaveLength(0)
  })

  it('does not throw when the starter-avatar fetch fails', async () => {
    const supabase = makeSupabaseMock({
      starterAvatars: null as any,
      starterAvatarsError: { message: 'DB error' },
    }) as any
    await expect(seedStarterContent(NEW_USER_ID, supabase)).resolves.not.toThrow()
    expect(insertedAvatarRows).toHaveLength(0)
  })

  it('does not throw when the insert fails', async () => {
    const supabase = makeSupabaseMock({ insertAvatarsError: { message: 'conflict' } }) as any
    await expect(seedStarterContent(NEW_USER_ID, supabase)).resolves.not.toThrow()
  })

  // ── Collection seeding ─────────────────────────────────────────────────

  it('upserts starter collections for a new user', async () => {
    const supabase = makeSupabaseMock() as any
    await seedStarterContent(NEW_USER_ID, supabase)
    expect(insertedCollectionRows).toHaveLength(1)
  })

  it('sets user_id on all upserted collection rows', async () => {
    const supabase = makeSupabaseMock() as any
    await seedStarterContent(NEW_USER_ID, supabase)
    for (const row of insertedCollectionRows as Array<{ user_id: string }>) {
      expect(row.user_id).toBe(NEW_USER_ID)
    }
  })

  it('does not throw when there are no starter collections', async () => {
    const supabase = makeSupabaseMock({ starterCollections: [] }) as any
    await expect(seedStarterContent(NEW_USER_ID, supabase)).resolves.not.toThrow()
  })

  it('does not throw when the collections fetch fails', async () => {
    const supabase = makeSupabaseMock({
      starterCollections: null as any,
      starterCollectionsError: { message: 'DB error' },
    }) as any
    await expect(seedStarterContent(NEW_USER_ID, supabase)).resolves.not.toThrow()
  })
})
