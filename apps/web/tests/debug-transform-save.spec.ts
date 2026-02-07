import { test, expect } from '@playwright/test'

/**
 * Debug test for transform save/load issue
 * 
 * Specifically testing the "robo check" avatar with LeftLeg mech_span_00003 rotation Y change
 */

test('debug rotation save/load on specific bit', async ({ page }) => {
  await page.goto('http://localhost:3000')
  await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__)
  await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton())

  console.log('\n=== STEP 1: Load "robo check" avatar ===')
  
  // Check if "robo check" avatar exists in localStorage
  const avatarExists = await page.evaluate(() => {
    const keys = Object.keys(localStorage).filter(k => k.startsWith('avatar_'))
    console.log('Available avatars:', keys)
    
    // Try to find "robo check" avatar
    for (const key of keys) {
      const json = localStorage.getItem(key)
      if (json) {
        const avatar = JSON.parse(json)
        if (avatar.name === 'robo check') {
          console.log('Found "robo check" with ID:', avatar.avatarId)
          return { exists: true, avatarId: avatar.avatarId, key, avatar }
        }
      }
    }
    return { exists: false }
  })

  if (!avatarExists.exists) {
    console.log('⚠ "robo check" avatar not found in localStorage')
    console.log('Please create an avatar named "robo check" with a mech_span_00003 bit on LeftLeg first')
    return
  }

  console.log('Found avatar:', avatarExists)

  // Load the avatar
  const avatarData = avatarExists.avatar
  await page.evaluate((avatar: any) => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    h.clearStore()
    return h.loadAvatarFromJSON(JSON.stringify(avatar))
  }, avatarData)

  console.log('\n=== STEP 2: Find the LeftLeg mech_span_00003 bit ===')
  
  const targetBit = await page.evaluate(() => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    const store = h.getStore()
    
    // Find bit on LeftLeg
    const leftLegBit = store.placedBits.find((bit: any) => 
      bit.jointId === 'LeftLeg' && bit.bitId === 'mech_span_00003'
    )
    
    if (!leftLegBit) {
      console.log('Available bits:', store.placedBits.map((b: any) => ({
        bitId: b.bitId,
        jointId: b.jointId,
        id: b.id
      })))
      return { found: false }
    }
    
    console.log('Found target bit:', {
      id: leftLegBit.id,
      bitId: leftLegBit.bitId,
      jointId: leftLegBit.jointId,
      rotation: leftLegBit.transform.rotation,
      isDirty: leftLegBit.isDirty
    })
    
    return { 
      found: true, 
      id: leftLegBit.id,
      initialRotation: leftLegBit.transform.rotation
    }
  })

  if (!targetBit.found) {
    console.log('⚠ Could not find mech_span_00003 on LeftLeg')
    return
  }

  console.log('Initial rotation Y:', targetBit.initialRotation[1])

  console.log('\n=== STEP 3: Modify rotation Y ===')
  
  const newRotationY = targetBit.initialRotation[1] + 0.5 // Add 0.5 radians
  const newRotation: [number, number, number] = [
    targetBit.initialRotation[0],
    newRotationY,
    targetBit.initialRotation[2]
  ]

  await page.evaluate(({ id, rotation }) => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    console.log('Updating bit rotation:', { id: id.slice(0, 8), rotation })
    h.updateBitTransforms(id, { rotation })
  }, { id: targetBit.id, rotation: newRotation })

  // Verify the update
  const afterUpdate = await page.evaluate((id: string) => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    const bit = h.getStore().placedBits.find((b: any) => b.id === id)
    console.log('After update:', {
      rotation: bit.transform.rotation,
      isDirty: bit.isDirty
    })
    return bit.transform.rotation
  }, targetBit.id)

  console.log('After update rotation Y:', afterUpdate[1])
  expect(afterUpdate[1]).toBeCloseTo(newRotationY, 5)

  console.log('\n=== STEP 4: Save avatar ===')
  
  const savedJSON = await page.evaluate(() => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    const json = h.serializeCurrentAvatar()
    console.log('Serialized JSON (bits):')
    const parsed = JSON.parse(json)
    parsed.bits.forEach((bit: any) => {
      if (bit.jointId === 'LeftLeg' && bit.bitId === 'mech_span_00003') {
        console.log('  Target bit in JSON:', {
          instanceId: bit.instanceId.slice(0, 8),
          rotation: bit.transform.rotation
        })
      }
    })
    return json
  })

  const savedData = JSON.parse(savedJSON)
  const savedBit = savedData.bits.find((b: any) => b.instanceId === targetBit.id)
  console.log('Saved rotation Y:', savedBit.transform.rotation[1])
  expect(savedBit.transform.rotation[1]).toBeCloseTo(newRotationY, 5)

  console.log('\n=== STEP 5: Clear and reload ===')
  
  await page.evaluate((json: string) => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    console.log('Clearing store...')
    h.clearStore()
    console.log('Loading from JSON...')
    return h.loadAvatarFromJSON(json)
  }, savedJSON)

  // Wait a bit for React to render
  await page.waitForTimeout(1000)

  console.log('\n=== STEP 6: Verify loaded rotation ===')
  
  const reloadedRotation = await page.evaluate((id: string) => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    const bit = h.getStore().placedBits.find((b: any) => b.id === id)
    console.log('After reload:', {
      rotation: bit.transform.rotation,
      isDirty: bit.isDirty
    })
    return bit.transform.rotation
  }, targetBit.id)

  console.log('Reloaded rotation Y:', reloadedRotation[1])
  console.log('Expected rotation Y:', newRotationY)
  console.log('Difference:', Math.abs(reloadedRotation[1] - newRotationY))

  // This is where the bug might show up - the rotation might have reverted
  expect(reloadedRotation[1]).toBeCloseTo(newRotationY, 5)

  console.log('\n✓ Test completed successfully')
})
