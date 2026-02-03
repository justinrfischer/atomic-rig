import { test, expect } from '@playwright/test'

/**
 * Diagnostic test to debug Super Robo save/load issue
 */
test.describe('Super Robo Save/Load Debug', () => {
  
  test('should show what happens during save and load cycle', async ({ page }) => {
    // Capture all console logs
    const logs: string[] = []
    page.on('console', msg => {
      const text = msg.text()
      logs.push(text)
      if (text.includes('[DEBUG]') || text.includes('Super') || text.includes('bits')) {
        console.log('BROWSER:', text)
      }
    })

    await page.goto('/')
    await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

    // 1. Create a test avatar
    console.log('\n=== STEP 1: Create Avatar ===')
    const created = await page.evaluate(() => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      
      // Place a bit
      const selectedId = h.placeBit('sunglasses', 'Head')
      
      // Get all bits to find the actual ID
      const allBits = h.getAllBitIds()
      const instanceId = allBits[0]?.id || selectedId
      
      // Get initial transform
      const initialTransform = h.getBitTransforms(instanceId)
      
      return {
        selectedId,
        instanceId,
        allBitsCount: allBits.length,
        initialTransform
      }
    })
    
    console.log('Selected ID:', created.selectedId)
    console.log('Instance ID:', created.instanceId)
    console.log('All bits count:', created.allBitsCount)
    console.log('Initial transform:', created.initialTransform)

    // 2. Transform the bit
    console.log('\n=== STEP 2: Transform Bit ===')
    const newTransform = {
      position: [1.5, 2.5, 3.5],
      rotation: [0.5, 0.5, 0.5],
      scale: [2, 2, 2]
    }
    
    await page.evaluate(({ id, t }) => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.updateBitTransforms(id, t)
    }, { id: created.instanceId, t: newTransform })
    
    const afterTransform = await page.evaluate((id: string) => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      return h.getBitTransforms(id)
    }, created.instanceId)
    
    console.log('After transform:', afterTransform)

    // 3. Save avatar
    console.log('\n=== STEP 3: Save Avatar ===')
    const savedJSON = await page.evaluate(() => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      return h.serializeCurrentAvatar()
    })
    
    const savedData = JSON.parse(savedJSON)
    
    console.log('Saved avatar ID:', savedData.avatarId)
    console.log('Saved bit count:', savedData.bits.length)
    console.log('Saved bit transform:', savedData.bits[0]?.transform)

    // 4. Clear store
    console.log('\n=== STEP 4: Clear Store ===')
    await page.evaluate(() => {
      (window as any).__AVATAR_TEST_HELPERS__.clearStore()
    })
    
    const afterClear = await page.evaluate(() => {
      return (window as any).__AVATAR_TEST_HELPERS__.getAllBitIds()
    })
    console.log('Bits after clear:', afterClear.length)

    // 5. Load avatar back
    console.log('\n=== STEP 5: Load Avatar ===')
    await page.evaluate(async (json: string) => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      
      console.log('[DEBUG] Loading from JSON, bit count:', JSON.parse(json).bits.length)
      console.log('[DEBUG] First bit transform:', JSON.parse(json).bits[0]?.transform)
      
      const result = h.loadAvatarFromJSON(json)
      console.log('[DEBUG] Load result:', result)
    }, savedJSON)
    
    // Wait for load to complete
    await page.waitForTimeout(1000)

    // 6. Check loaded state
    console.log('\n=== STEP 6: Verify Loaded State ===')
    const loaded = await page.evaluate(() => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      const allBits = h.getAllBitIds()
      
      console.log('[DEBUG] Bits in store after load:', allBits)
      
      // Get first bit (should be the one we loaded)
      const firstBit = allBits[0]
      const transforms = firstBit ? h.getBitTransforms(firstBit.id) : null
      
      return {
        bitCount: allBits.length,
        firstBit: firstBit ? {
          id: firstBit.id,
          bitId: firstBit.bitId,
          transform: transforms
        } : null
      }
    })
    
    console.log('Loaded bit count:', loaded.bitCount)
    console.log('First bit in store:', loaded.firstBit)

    // 7. Compare transforms
    console.log('\n=== STEP 7: Compare Transforms ===')
    console.log('Expected:', newTransform)
    console.log('Got:', loaded.firstBit?.transform)
    
    if (loaded.firstBit) {
      const match = 
        Math.abs(loaded.firstBit.transform.position[0] - newTransform.position[0]) < 0.01 &&
        Math.abs(loaded.firstBit.transform.position[1] - newTransform.position[1]) < 0.01 &&
        Math.abs(loaded.firstBit.transform.position[2] - newTransform.position[2]) < 0.01
      
      console.log('Transforms match:', match)
      
      expect(loaded.bitCount).toBe(1)
      expect(loaded.firstBit.transform.position[0]).toBeCloseTo(newTransform.position[0], 2)
      expect(loaded.firstBit.transform.position[1]).toBeCloseTo(newTransform.position[1], 2)
      expect(loaded.firstBit.transform.position[2]).toBeCloseTo(newTransform.position[2], 2)
      
      console.log('✓ Transform preservation PASSED')
    } else {
      console.log('✗ No bit found after load - FAILED')
      expect(loaded.bitCount).toBeGreaterThan(0)
    }
  })
})
