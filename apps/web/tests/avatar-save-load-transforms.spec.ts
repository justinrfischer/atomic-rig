import { test, expect } from '@playwright/test'

test('avatar save/load preserves bit transforms', async ({ page }) => {
  await page.goto('/')

  // Wait for app to initialize and expose the avatar store helpers
  await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__)

  // Place a known head bit (sunglasses) programmatically and set transforms
  const placeResult = await page.evaluate(() => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    const instanceId = h.placeBit('sunglasses', 'Head')
    
    // Immediately check what's in the store
    const serialized = h.serializeCurrentAvatar()
    const parsed = JSON.parse(serialized)
    
    return {
      returnedInstanceId: instanceId,
      bitsInStore: parsed.bits.map((b: any) => ({ instanceId: b.instanceId, bitId: b.bitId, jointId: b.jointId }))
    }
  })
  
  console.log('Place result:', JSON.stringify(placeResult, null, 2))
  
  const bitId = placeResult.returnedInstanceId
  const actualInstanceId = placeResult.bitsInStore[0]?.instanceId

  // Apply distinct translate/rotate/scale values
  const transforms = {
    position: [0.5, 0.25, -0.75],
    rotation: [0.1, 0.5, -0.2],
    scale: [1.5, 0.8, 0.9],
  }

  // Update transforms using the actual instance ID from the store
  const updateResult = await page.evaluate(({ id, t }) => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    const success = h.updateBitTransforms(id, t)
    const afterTransforms = h.getBitTransforms(id)
    return { success, afterTransforms, id }
  }, { id: actualInstanceId, t: transforms })
  
  console.log('Update result:', JSON.stringify(updateResult, null, 2))

  // Serialize current avatar to JSON
  const serialized = await page.evaluate(() => {
    return (window as any).__AVATAR_TEST_HELPERS__.serializeCurrentAvatar()
  })
  
  console.log('Serialized before load:', serialized)

  // Clear the store and then load from the serialized JSON
  // Wait for skeleton to be ready (has Head bone) before loading
  await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__ && (window as any).__AVATAR_TEST_HELPERS__.hasBone('Head'), null, { timeout: 10000 })
  await page.evaluate(async (s: string) => {
    ;(window as any).__AVATAR_TEST_HELPERS__.clearStore()
    return (window as any).__AVATAR_TEST_HELPERS__.loadAvatarFromJSON(s)
  }, serialized)

  // Read back transforms for the bit after hydration using the actual instanceId
  const rehydrated = await page.evaluate((id: string) => {
    return (window as any).__AVATAR_TEST_HELPERS__.getBitTransforms(id)
  }, actualInstanceId)

  // Debug: serialize store after hydration and ensure the instance id exists
  const serializedAfter = await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.serializeCurrentAvatar())
  console.log('Serialized after load:', serializedAfter)
  
  const parsedAfter = JSON.parse(serializedAfter)
  const found = parsedAfter.bits.find((b: any) => b.instanceId === actualInstanceId)
  // Expect the serialized post-load to include the same instanceId
  expect(found).toBeDefined()
  
  console.log('Rehydrated transforms:', JSON.stringify(rehydrated, null, 2))
  console.log('Expected transforms:', JSON.stringify(transforms, null, 2))

  // Assert transforms match (within tolerance for floating point)
  const approxEqual = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-4)
  expect(rehydrated).toBeDefined()
  expect(approxEqual(rehydrated.position, transforms.position)).toBeTruthy()
  expect(approxEqual(rehydrated.rotation, transforms.rotation)).toBeTruthy()
  expect(approxEqual(rehydrated.scale, transforms.scale)).toBeTruthy()
})
