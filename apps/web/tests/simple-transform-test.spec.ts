import { test, expect } from '@playwright/test'

/**
 * Simple test for transform save/load bug
 * Run with: npx playwright test tests/simple-transform-test.spec.ts --headed
 */

test('transform save and reload', async ({ page }) => {
  console.log('\n=== Starting Transform Save/Load Test ===\n')
  
  await page.goto('http://localhost:3000')
  await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__, { timeout: 10000 })
  await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

  console.log('Step 1: Clear store and place bit')
  await page.evaluate(() => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    h.clearStore()
  })

  const instanceId = await page.evaluate(() => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    return h.placeBit('mech_span_00003', 'LeftLeg')
  })

  console.log('Placed bit with ID:', instanceId)

  // Wait for bit to render
  await page.waitForTimeout(1000)

  console.log('Step 2: Get initial rotation')
  const initialRot = await page.evaluate((id: string) => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    const transforms = h.getBitTransforms(id)
    console.log('Initial rotation:', transforms.rotation)
    return transforms.rotation
  }, instanceId)

  console.log('Initial rotation Y:', initialRot[1])

  console.log('Step 3: Modify rotation Y')
  const newRotY = initialRot[1] + 0.5
  const newRotation: [number, number, number] = [initialRot[0], newRotY, initialRot[2]]

  await page.evaluate(({ id, rot }) => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    console.log('Updating rotation to:', rot)
    h.updateBitTransforms(id, { rotation: rot })
  }, { id: instanceId, rot: newRotation })

  // Wait for update to propagate
  await page.waitForTimeout(500)

  const afterUpdate = await page.evaluate((id: string) => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    const transforms = h.getBitTransforms(id)
    console.log('After update rotation:', transforms.rotation)
    return transforms.rotation
  }, instanceId)

  console.log('After update rotation Y:', afterUpdate[1])
  expect(afterUpdate[1]).toBeCloseTo(newRotY, 5)

  console.log('Step 4: Save avatar')
  const savedJSON = await page.evaluate(() => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    const json = h.serializeCurrentAvatar()
    const parsed = JSON.parse(json)
    console.log('Saved bits:', parsed.bits.map((b: any) => ({
      bitId: b.bitId,
      jointId: b.jointId,
      rotation: b.transform.rotation
    })))
    return json
  })

  const savedData = JSON.parse(savedJSON)
  const savedBit = savedData.bits[0]
  console.log('Saved rotation Y:', savedBit.transform.rotation[1])
  expect(savedBit.transform.rotation[1]).toBeCloseTo(newRotY, 5)

  console.log('Step 5: Clear and reload')
  await page.evaluate((json: string) => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    console.log('Clearing store...')
    h.clearStore()
  }, savedJSON)

  // Wait for clear to complete
  await page.waitForTimeout(500)

  await page.evaluate(async (json: string) => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    console.log('Loading avatar...')
    const result = await h.loadAvatarFromJSON(json)
    console.log('Load result:', result)
  }, savedJSON)

  // Wait for bits to render
  await page.waitForTimeout(2000)

  console.log('Step 6: Check reloaded rotation')
  const reloadedRot = await page.evaluate((id: string) => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    const transforms = h.getBitTransforms(id)
    console.log('Reloaded rotation:', transforms ? transforms.rotation : 'NOT FOUND')
    return transforms ? transforms.rotation : null
  }, instanceId)

  if (!reloadedRot) {
    throw new Error('Bit not found after reload!')
  }

  console.log('Reloaded rotation Y:', reloadedRot[1])
  console.log('Expected rotation Y:', newRotY)
  console.log('Difference:', Math.abs(reloadedRot[1] - newRotY))

  // This is the key assertion - does the rotation persist?
  expect(reloadedRot[1]).toBeCloseTo(newRotY, 3)

  console.log('\n✅ Test PASSED - Rotation persisted correctly!\n')
})
