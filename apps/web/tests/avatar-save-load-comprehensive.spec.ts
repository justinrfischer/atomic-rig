import { test, expect } from '@playwright/test'

/**
 * Comprehensive Avatar Save/Load Test Suite
 * 
 * Tests bit transform preservation across:
 * - Initial placement
 * - Transform modifications
 * - Save to JSON
 * - Load from JSON
 * - Multiple save/load cycles
 * - Single and multiple bits
 */

test.describe('Avatar Save/Load Transform Preservation', () => {
  
  test('single bit: place, transform, save, load - preserves transforms', async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

    console.log('\n=== TEST: Single Bit Save/Load ===\n')

    // 1. Place a bit
    const placeResult = await page.evaluate(() => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      const instanceId = h.placeBit('sunglasses', 'Head')
      const serialized = h.serializeCurrentAvatar()
      const parsed = JSON.parse(serialized)
      return {
        returnedInstanceId: instanceId,
        actualInstanceId: parsed.bits[0]?.instanceId,
        placedBit: parsed.bits[0]
      }
    })

    console.log('Placed bit:', placeResult.actualInstanceId)

    // 2. Apply transforms
    const transforms = {
      position: [0.5, 0.25, -0.75],
      rotation: [0.1, 0.5, -0.2],
      scale: [1.5, 0.8, 0.9],
    }

    await page.evaluate(({ id, t }) => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.updateBitTransforms(id, t)
    }, { id: placeResult.actualInstanceId, t: transforms })

    console.log('Applied transforms:', transforms)

    // 3. Serialize to JSON
    const savedJSON = await page.evaluate(() => {
      return (window as any).__AVATAR_TEST_HELPERS__.serializeCurrentAvatar()
    })

    const saved = JSON.parse(savedJSON)
    console.log('Saved bit transforms:', saved.bits[0].transform)

    // 4. Clear store and reload
    await page.waitForFunction(() => (window as any).__AVATAR_TEST_HELPERS__.hasBone('Head'))
    await page.evaluate((json: string) => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.clearStore()
      return h.loadAvatarFromJSON(json)
    }, savedJSON)

    console.log('Cleared and reloaded avatar')

    // 5. Verify transforms match
    const reloaded = await page.evaluate((id: string) => {
      return (window as any).__AVATAR_TEST_HELPERS__.getBitTransforms(id)
    }, placeResult.actualInstanceId)

    console.log('Reloaded bit transforms:', reloaded)

    // Assert exact match
    expect(reloaded).toBeDefined()
    expect(reloaded.position).toEqual(transforms.position)
    expect(reloaded.rotation).toEqual(transforms.rotation)
    expect(reloaded.scale).toEqual(transforms.scale)

    console.log('✓ Single bit save/load PASSED\n')
  })

  test('multiple bits: place several, transform, save, load - all preserve transforms', async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

    console.log('\n=== TEST: Multiple Bits Save/Load ===\n')

    // 1. Place multiple bits on different bones
    const placedBits = await page.evaluate(() => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.placeBit('sunglasses', 'Head')
      h.placeBit('damaged-helmet', 'LeftHand')
      h.placeBit('water-bottle', 'RightHand')
      
      const serialized = h.serializeCurrentAvatar()
      const parsed = JSON.parse(serialized)
      return parsed.bits.map((b: any) => ({
        instanceId: b.instanceId,
        bitId: b.bitId,
        jointId: b.jointId
      }))
    })

    console.log('Placed bits:', placedBits)

    // 2. Apply different transforms to each bit
    const transformSets = [
      { position: [0.1, 0.2, 0.3], rotation: [0.5, 0.0, 0.0], scale: [1.2, 1.2, 1.2] },
      { position: [-0.5, 0.1, 0.2], rotation: [0.0, 0.3, 0.1], scale: [0.8, 0.8, 0.8] },
      { position: [0.3, -0.1, 0.0], rotation: [0.2, 0.2, 0.2], scale: [1.5, 1.0, 1.5] },
    ]

    for (let i = 0; i < placedBits.length; i++) {
      await page.evaluate(({ id, t }) => {
        const h = (window as any).__AVATAR_TEST_HELPERS__
        h.updateBitTransforms(id, t)
      }, { id: placedBits[i].instanceId, t: transformSets[i] })
    }

    console.log('Applied transforms to all bits')

    // 3. Save avatar
    const savedJSON = await page.evaluate(() => {
      return (window as any).__AVATAR_TEST_HELPERS__.serializeCurrentAvatar()
    })

    const saved = JSON.parse(savedJSON)
    console.log('Saved', saved.bits.length, 'bits')

    // 4. Clear and reload
    await page.evaluate((json: string) => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.clearStore()
      return h.loadAvatarFromJSON(json)
    }, savedJSON)

    console.log('Reloaded avatar')

    // 5. Verify each bit's transforms match
    for (let i = 0; i < placedBits.length; i++) {
      const reloaded = await page.evaluate((id: string) => {
        return (window as any).__AVATAR_TEST_HELPERS__.getBitTransforms(id)
      }, placedBits[i].instanceId)

      console.log(`Bit ${i} (${placedBits[i].bitId} on ${placedBits[i].jointId}):`)
      console.log('  Expected:', transformSets[i])
      console.log('  Got:', reloaded)

      expect(reloaded).toBeDefined()
      expect(reloaded.position).toEqual(transformSets[i].position)
      expect(reloaded.rotation).toEqual(transformSets[i].rotation)
      expect(reloaded.scale).toEqual(transformSets[i].scale)
    }

    console.log('✓ Multiple bits save/load PASSED\n')
  })

  test('modify loaded avatar: load, modify, save, load - preserves new transforms', async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

    console.log('\n=== TEST: Modify Loaded Avatar ===\n')

    // 1. Create initial avatar with bit
    const initialJSON = await page.evaluate(() => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.placeBit('sunglasses', 'Head')
      h.updateBitTransforms(
        JSON.parse(h.serializeCurrentAvatar()).bits[0].instanceId,
        { position: [1, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
      )
      return h.serializeCurrentAvatar()
    })

    console.log('Created initial avatar')

    // 2. Load avatar
    await page.evaluate((json: string) => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.clearStore()
      return h.loadAvatarFromJSON(json)
    }, initialJSON)

    const loadedBitId = JSON.parse(initialJSON).bits[0].instanceId
    console.log('Loaded avatar, bit ID:', loadedBitId)

    // 3. Modify the loaded bit
    const newTransforms = {
      position: [2, 3, 4],
      rotation: [0.5, 0.5, 0.5],
      scale: [2, 2, 2]
    }

    await page.evaluate(({ id, t }) => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.updateBitTransforms(id, t)
    }, { id: loadedBitId, t: newTransforms })

    console.log('Modified bit transforms:', newTransforms)

    // 4. Save modified avatar
    const modifiedJSON = await page.evaluate(() => {
      return (window as any).__AVATAR_TEST_HELPERS__.serializeCurrentAvatar()
    })

    // 5. Reload and verify
    await page.evaluate((json: string) => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.clearStore()
      return h.loadAvatarFromJSON(json)
    }, modifiedJSON)

    const reloaded = await page.evaluate((id: string) => {
      return (window as any).__AVATAR_TEST_HELPERS__.getBitTransforms(id)
    }, loadedBitId)

    console.log('Reloaded modified bit:', reloaded)

    expect(reloaded).toBeDefined()
    expect(reloaded.position).toEqual(newTransforms.position)
    expect(reloaded.rotation).toEqual(newTransforms.rotation)
    expect(reloaded.scale).toEqual(newTransforms.scale)

    console.log('✓ Modify loaded avatar PASSED\n')
  })

  test('multiple save/load cycles: transforms remain stable', async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__)
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

    console.log('\n=== TEST: Multiple Save/Load Cycles ===\n')

    // 1. Create avatar
    const transforms = {
      position: [0.789, -0.456, 0.123],
      rotation: [0.111, 0.222, 0.333],
      scale: [1.234, 0.876, 1.567]
    }

    let currentJSON = await page.evaluate((t) => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.placeBit('sunglasses', 'Head')
      const bitId = JSON.parse(h.serializeCurrentAvatar()).bits[0].instanceId
      h.updateBitTransforms(bitId, t)
      return h.serializeCurrentAvatar()
    }, transforms)

    const bitId = JSON.parse(currentJSON).bits[0].instanceId

    // 2. Perform multiple save/load cycles
    for (let cycle = 1; cycle <= 3; cycle++) {
      console.log(`Cycle ${cycle}:`)
      
      // Load
      await page.evaluate((json: string) => {
        const h = (window as any).__AVATAR_TEST_HELPERS__
        h.clearStore()
        return h.loadAvatarFromJSON(json)
      }, currentJSON)

      // Verify transforms
      const reloaded = await page.evaluate((id: string) => {
        return (window as any).__AVATAR_TEST_HELPERS__.getBitTransforms(id)
      }, bitId)

      console.log('  Transforms:', reloaded)

      expect(reloaded).toBeDefined()
      expect(reloaded.position[0]).toBeCloseTo(transforms.position[0], 4)
      expect(reloaded.position[1]).toBeCloseTo(transforms.position[1], 4)
      expect(reloaded.position[2]).toBeCloseTo(transforms.position[2], 4)
      expect(reloaded.rotation[0]).toBeCloseTo(transforms.rotation[0], 4)
      expect(reloaded.rotation[1]).toBeCloseTo(transforms.rotation[1], 4)
      expect(reloaded.rotation[2]).toBeCloseTo(transforms.rotation[2], 4)
      expect(reloaded.scale[0]).toBeCloseTo(transforms.scale[0], 4)
      expect(reloaded.scale[1]).toBeCloseTo(transforms.scale[1], 4)
      expect(reloaded.scale[2]).toBeCloseTo(transforms.scale[2], 4)

      // Save again
      currentJSON = await page.evaluate(() => {
        return (window as any).__AVATAR_TEST_HELPERS__.serializeCurrentAvatar()
      })
    }

    console.log('✓ Multiple save/load cycles PASSED\n')
  })
})
