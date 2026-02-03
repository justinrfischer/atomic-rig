import { test, expect } from '@playwright/test'

/**
 * Test that simulates the real user flow:
 * 1. Open editor with avatarId URL parameter (like clicking "Open Editor" from avatars page)
 * 2. Verify bits are loaded
 */
test.describe('Avatar Loading from URL', () => {
  
  test('should load avatar when opening editor with avatarId param', async ({ page }) => {
    // Capture console logs
    page.on('console', msg => {
      const text = msg.text()
      if (text.includes('[EditorContent]') || text.includes('[hydrateStore]') || text.includes('[loadAvatarFromCollection]')) {
        console.log('BROWSER:', text)
      }
    })

    // First, create and save an avatar to localStorage
    await page.goto('/')
    await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

    // Create an avatar with bits
    const { avatarId, bitInstances } = await page.evaluate(() => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      
      // Place some bits
      h.placeBit('sunglasses', 'Head')
      h.placeBit('damaged-helmet', 'LeftHand')
      
      // Apply transforms
      const json = h.serializeCurrentAvatar()
      const parsed = JSON.parse(json)
      
      // Save to localStorage (simulating what the app does)
      localStorage.setItem(`avatar_${parsed.avatarId}`, json)
      
      // Also add to avatars list
      const avatars = JSON.parse(localStorage.getItem('avatars') || '[]')
      avatars.push({
        avatarId: parsed.avatarId,
        name: parsed.name,
        lastModified: parsed.lastModified,
        createdDate: parsed.createdDate,
        bitCount: parsed.bits.length,
        thumbnail: null,
        tags: [],
        description: '',
        isPublic: false
      })
      localStorage.setItem('avatars', JSON.stringify(avatars))
      
      return {
        avatarId: parsed.avatarId,
        bitInstances: parsed.bits.map((b: any) => ({
          instanceId: b.instanceId,
          bitId: b.bitId,
          jointId: b.jointId
        }))
      }
    })

    console.log('Created avatar:', avatarId)
    console.log('Bit instances:', bitInstances)

    // Verify it was saved to localStorage
    const storageCheck = await page.evaluate((id: string) => {
      const avatarKey = `avatar_${id}`
      const avatarData = localStorage.getItem(avatarKey)
      const avatarsList = localStorage.getItem('avatars')
      return {
        avatarExists: !!avatarData,
        avatarsListLength: avatarsList ? JSON.parse(avatarsList).length : 0,
        keys: Object.keys(localStorage).filter(k => k.startsWith('avatar_'))
      }
    }, avatarId)
    
    console.log('Storage check:', storageCheck)

    // Now navigate to a fresh page with the avatarId parameter (simulating "Open Editor")
    await page.goto(`/?avatarId=${avatarId}`)
    await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__)
    
    // Wait a bit for the avatar to load
    await page.waitForTimeout(2000)

    // Check if bits are loaded
    const loadedBits = await page.evaluate(() => {
      return (window as any).__AVATAR_TEST_HELPERS__.getAllBitIds()
    })

    console.log('Loaded bits after navigation:', loadedBits)

    // Verify the bits are there
    expect(loadedBits.length).toBe(bitInstances.length)
    expect(loadedBits[0].bitId).toBe(bitInstances[0].bitId)
    expect(loadedBits[1].bitId).toBe(bitInstances[1].bitId)

    console.log('✓ Avatar loaded successfully from URL parameter')
  })

  test('should load avatar from quick load sidebar', async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

    // Create and save an avatar
    const { avatarId, avatarName, bitInstances } = await page.evaluate(() => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      
      // Set a name
      const store = (window as any).useAvatarStore?.getState?.()
      if (store) {
        store.setAvatarName('Test Avatar for Quick Load')
      }
      
      // Place bits
      h.placeBit('sunglasses', 'Head')
      h.placeBit('water-bottle', 'RightHand')
      
      // Serialize and save
      const json = h.serializeCurrentAvatar()
      const parsed = JSON.parse(json)
      
      localStorage.setItem(`avatar_${parsed.avatarId}`, json)
      
      const avatars = JSON.parse(localStorage.getItem('avatars') || '[]')
      avatars.push({
        avatarId: parsed.avatarId,
        name: parsed.name,
        lastModified: parsed.lastModified,
        createdDate: parsed.createdDate,
        bitCount: parsed.bits.length,
        thumbnail: null,
        tags: [],
        description: '',
        isPublic: false
      })
      localStorage.setItem('avatars', JSON.stringify(avatars))
      
      return {
        avatarId: parsed.avatarId,
        avatarName: parsed.name,
        bitInstances: parsed.bits.map((b: any) => ({
          instanceId: b.instanceId,
          bitId: b.bitId
        }))
      }
    })

    console.log('Created avatar for quick load:', avatarId, avatarName)

    // Clear the current avatar
    await page.evaluate(() => {
      (window as any).__AVATAR_TEST_HELPERS__.clearStore()
    })

    // Wait a moment
    await page.waitForTimeout(500)

    // Verify store is empty
    const emptyCheck = await page.evaluate(() => {
      return (window as any).__AVATAR_TEST_HELPERS__.getAllBitIds()
    })
    expect(emptyCheck.length).toBe(0)

    // Now simulate clicking quick load by directly calling the load function
    // (In real UI, this would be triggered by clicking an avatar in the sidebar)
    await page.evaluate(async (id: string) => {
      const { loadAvatarFromCollection } = await import('@/lib/avatarCollection')
      const { hydrateStoreAsync } = await import('@/lib/avatarSerializer')
      
      const avatar = loadAvatarFromCollection(id)
      if (avatar) {
        await hydrateStoreAsync(avatar)
      }
    }, avatarId)

    // Wait for load to complete
    await page.waitForTimeout(1000)

    // Check if bits are loaded
    const loadedBits = await page.evaluate(() => {
      return (window as any).__AVATAR_TEST_HELPERS__.getAllBitIds()
    })

    console.log('Loaded bits after quick load:', loadedBits)

    // Verify
    expect(loadedBits.length).toBe(bitInstances.length)
    expect(loadedBits[0].bitId).toBe(bitInstances[0].bitId)

    console.log('✓ Quick load works correctly')
  })
})
