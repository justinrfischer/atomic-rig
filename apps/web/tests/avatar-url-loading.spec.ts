import { test, expect } from '@playwright/test'

/**
 * Tests for avatar loading via URL ?avatarId= parameter and quick-load sidebar.
 *
 * The regression this file guards against:
 *   activeSkeleton (metadata) and boneObjects (Three.js refs) are module-level
 *   singletons in skeleton.ts.  Before the fix they were never cleared when the
 *   Skeleton component unmounted on Viewport remount. waitForSkeleton() only
 *   checked activeSkeleton, so on the SECOND navigation it resolved immediately
 *   with stale boneObjects, and TransformableBit parented bits to orphaned
 *   Three.js objects that were no longer in the scene.
 *
 *   Fix: resetSkeleton() is called on Skeleton unmount; waitForSkeleton() now
 *   requires BOTH activeSkeleton and boneObjects to be populated before resolving.
 */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Save a freshly-built avatar to localStorage, return its id and bit list. */
async function createAndSaveAvatar(
  page: any,
  bits: Array<{ bitId: string; jointId: string }>,
  name = 'Test Avatar'
) {
  return page.evaluate(
    ({ bits, name }: { bits: any[]; name: string }) => {
      const h = (window as any).__AVATAR_TEST_HELPERS__

      const store = (window as any).useAvatarStore?.getState?.()
      if (store) store.setAvatarName(name)

      bits.forEach((b) => h.placeBit(b.bitId, b.jointId))

      const json = h.serializeCurrentAvatar()
      const parsed = JSON.parse(json)

      localStorage.setItem(`avatar_${parsed.avatarId}`, json)

      const list = JSON.parse(localStorage.getItem('avatars') || '[]')
      list.push({
        avatarId: parsed.avatarId,
        name: parsed.name,
        lastModified: parsed.lastModified,
        createdDate: parsed.createdDate,
        bitCount: parsed.bits.length,
        thumbnail: null,
        tags: [],
        description: '',
        isPublic: false,
      })
      localStorage.setItem('avatars', JSON.stringify(list))

      return {
        avatarId: parsed.avatarId,
        bitInstances: parsed.bits.map((b: any) => ({
          instanceId: b.instanceId,
          bitId: b.bitId,
          jointId: b.jointId,
        })),
      }
    },
    { bits, name }
  )
}

/** Wait until the store exposes exactly `expectedCount` placed bits. */
async function waitForBitCount(page: any, expectedCount: number, timeout = 10000) {
  await page.waitForFunction(
    (n: number) => (window as any).__AVATAR_TEST_HELPERS__?.getAllBitIds()?.length === n,
    expectedCount,
    { timeout }
  )
}

/** Boot the editor and wait for the test-helper object to appear. */
async function bootEditor(page: any, url = '/') {
  await page.goto(url)
  await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__, null, {
    timeout: 15000,
  })
}

// ---------------------------------------------------------------------------

test.describe('Avatar Loading from URL', () => {
  
  test('cold load: loads avatar from ?avatarId= URL (fresh page)', async ({ page }) => {
    page.on('console', (msg) => {
      const t = msg.text()
      if (
        t.includes('[EditorContent]') ||
        t.includes('[hydrateStore]') ||
        t.includes('[loadAvatarFromCollection]')
      ) {
        console.log('BROWSER:', t)
      }
    })

    // Create and persist an avatar while the app is already running
    await bootEditor(page)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

    const { avatarId, bitInstances } = await createAndSaveAvatar(page, [
      { bitId: 'sunglasses', jointId: 'Head' },
      { bitId: 'damaged-helmet', jointId: 'LeftHand' },
    ])

    console.log('Created avatar:', avatarId, 'bits:', bitInstances.length)

    // Navigate to a fresh URL with the avatarId (simulates "Open Editor" from avatars page)
    await bootEditor(page, `/?avatarId=${avatarId}`)
    // waitForSkeleton now checks BOTH activeSkeleton and boneObjects (the fix)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())
    await waitForBitCount(page, bitInstances.length)

    const loadedBits = await page.evaluate(() =>
      (window as any).__AVATAR_TEST_HELPERS__.getAllBitIds()
    )

    console.log('Loaded bits after navigation:', loadedBits)

    expect(loadedBits.length).toBe(bitInstances.length)
    expect(loadedBits[0].bitId).toBe(bitInstances[0].bitId)
    expect(loadedBits[1].bitId).toBe(bitInstances[1].bitId)

    console.log('✓ Cold URL load works correctly')
  })

  // ── THE KEY REGRESSION TEST ────────────────────────────────────────────────
  // Before the fix, navigating from ?avatarId=A to ?avatarId=B in the same
  // browser session would leave bits invisible because:
  //   • activeSkeleton was never cleared on Skeleton unmount
  //   • waitForSkeleton() resolved immediately with stale boneObjects
  //   • TransformableBit parented to orphaned Three.js objects
  test('hot load: loads a different avatar after the first URL load (regression)', async ({
    page,
  }) => {
    await bootEditor(page)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

    // Create two distinct avatars
    const { avatarId: idA, bitInstances: bitsA } = await createAndSaveAvatar(
      page,
      [{ bitId: 'sunglasses', jointId: 'Head' }],
      'Avatar A'
    )

    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.clearStore())

    const { avatarId: idB, bitInstances: bitsB } = await createAndSaveAvatar(
      page,
      [
        { bitId: 'damaged-helmet', jointId: 'Head' },
        { bitId: 'water-bottle', jointId: 'RightHand' },
      ],
      'Avatar B'
    )

    console.log('Avatar A:', idA, 'bits:', bitsA.length)
    console.log('Avatar B:', idB, 'bits:', bitsB.length)

    // Load Avatar A via URL
    await bootEditor(page, `/?avatarId=${idA}`)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())
    await waitForBitCount(page, bitsA.length)

    const afterA = await page.evaluate(() =>
      (window as any).__AVATAR_TEST_HELPERS__.getAllBitIds()
    )
    expect(afterA.length).toBe(bitsA.length)
    expect(afterA[0].bitId).toBe(bitsA[0].bitId)
    console.log('✓ Loaded Avatar A')

    // Navigate from A → B in the SAME session — this is the regression case.
    // The Viewport remounts (key changes A→B), Skeleton unmounts then remounts.
    // With the fix: resetSkeleton() is called → waitForSkeleton waits for
    // fresh boneObjects → bits correctly parented to new skeleton bones.
    await page.goto(`/?avatarId=${idB}`)
    await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__, null, {
      timeout: 15000,
    })
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())
    await waitForBitCount(page, bitsB.length)

    const afterB = await page.evaluate(() =>
      (window as any).__AVATAR_TEST_HELPERS__.getAllBitIds()
    )

    expect(afterB.length).toBe(bitsB.length)
    const loadedBitIds = afterB.map((b: any) => b.bitId).sort()
    const expectedBitIds = bitsB.map((b: any) => b.bitId).sort()
    expect(loadedBitIds).toEqual(expectedBitIds)

    console.log('✓ Hot URL re-load regression test passed')
  })

  test('quick load: sidebar loads avatar into store', async ({ page }) => {
    await bootEditor(page)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

    const { avatarId, bitInstances } = await createAndSaveAvatar(
      page,
      [
        { bitId: 'sunglasses', jointId: 'Head' },
        { bitId: 'water-bottle', jointId: 'RightHand' },
      ],
      'Quick Load Avatar'
    )

    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.clearStore())
    await waitForBitCount(page, 0)

    // Simulate what AvatarSidebar.handleAvatarClick does
    await page.evaluate(async (id: string) => {
      const { loadAvatarFromCollection } = await import('@/lib/avatarCollection')
      const { hydrateStoreAsync } = await import('@/lib/avatarSerializer')
      const avatar = loadAvatarFromCollection(id)
      if (avatar) await hydrateStoreAsync(avatar)
    }, avatarId)

    await waitForBitCount(page, bitInstances.length)

    const loadedBits = await page.evaluate(() =>
      (window as any).__AVATAR_TEST_HELPERS__.getAllBitIds()
    )

    expect(loadedBits.length).toBe(bitInstances.length)
    expect(loadedBits[0].bitId).toBe(bitInstances[0].bitId)

    console.log('✓ Quick load (sidebar) works correctly')
  })

  test('URL load and quick load produce identical store state', async ({ page }) => {
    await bootEditor(page)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

    const { avatarId, bitInstances } = await createAndSaveAvatar(
      page,
      [{ bitId: 'sunglasses', jointId: 'Head' }],
      'Consistency Avatar'
    )

    // Quick-load path
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.clearStore())
    await page.evaluate(async (id: string) => {
      const { loadAvatarFromCollection } = await import('@/lib/avatarCollection')
      const { hydrateStoreAsync } = await import('@/lib/avatarSerializer')
      const avatar = loadAvatarFromCollection(id)
      if (avatar) await hydrateStoreAsync(avatar)
    }, avatarId)
    await waitForBitCount(page, bitInstances.length)

    const quickLoadState = await page.evaluate(() => {
      const b = (window as any).__AVATAR_TEST_HELPERS__.getAllBitIds()
      const s = (window as any).__AVATAR_TEST_HELPERS__.getStore()
      return { bits: b, avatarId: s.avatarId }
    })

    // URL-load path (triggers Viewport remount → skeleton reset)
    await bootEditor(page, `/?avatarId=${avatarId}`)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())
    await waitForBitCount(page, bitInstances.length)

    const urlLoadState = await page.evaluate(() => {
      const b = (window as any).__AVATAR_TEST_HELPERS__.getAllBitIds()
      const s = (window as any).__AVATAR_TEST_HELPERS__.getStore()
      return { bits: b, avatarId: s.avatarId }
    })

    expect(urlLoadState.avatarId).toBe(quickLoadState.avatarId)
    expect(urlLoadState.bits.length).toBe(quickLoadState.bits.length)
    const urlBitIds = urlLoadState.bits.map((b: any) => b.bitId).sort()
    const quickBitIds = quickLoadState.bits.map((b: any) => b.bitId).sort()
    expect(urlBitIds).toEqual(quickBitIds)

    console.log('✓ URL load and quick load produce identical store state')
  })
})
