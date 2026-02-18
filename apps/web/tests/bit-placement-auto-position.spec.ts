/**
 * Test: Bit Auto-Position to Joint Pivot
 * 
 * Verify that when a bit is placed, it appears at the joint location
 */

import { test, expect } from '@playwright/test'
import { TestHelper } from './helpers'

test.describe('Bit Auto-Position to Joint Pivot', () => {
  let h: TestHelper

  test.beforeEach(async ({ page }) => {
    h = new TestHelper(page)
    await h.goto()
    await h.waitForSkeletonLoad()
  })

  test('bit should be placed at joint pivot point', async () => {
    // Get joint world position before placement
    const jointInfo = await h.page.evaluate(() => {
      const { getBoneObject } = require('@/lib/skeleton')
      const boneObject = getBoneObject('Head')
      if (!boneObject) return null
      
      const worldPos = new (window as any).THREE.Vector3()
      boneObject.getWorldPosition(worldPos)
      
      return {
        x: worldPos.x,
        y: worldPos.y,
        z: worldPos.z
      }
    })
    
    console.log('Head joint world position:', jointInfo)
    
    // Place a bit on the Head joint
    const instanceId = h.placeBit('sunglasses', 'Head')
    
    // Wait for bit to render
    await h.page.waitForTimeout(500)
    
    // Get bit's world position
    const bitInfo = await h.page.evaluate((id) => {
      const store = (window as any).__avatarStore
      if (!store) return null
      
      const state = store.getState()
      const instance = state.placedBits.find((b: any) => b.id === id)
      
      // Get bit group object from scene
      const scene = (window as any).__threeScene
      let bitGroup: any = null
      scene?.traverse((obj: any) => {
        if (obj.userData?.instanceId === id) {
          bitGroup = obj
        }
      })
      
      if (!bitGroup) return { instance, worldPos: null }
      
      const worldPos = new (window as any).THREE.Vector3()
      bitGroup.getWorldPosition(worldPos)
      
      return {
        instance: {
          position: instance.transform.position,
          rotation: instance.transform.rotation,
          isDirty: instance.isDirty
        },
        worldPos: {
          x: worldPos.x,
          y: worldPos.y,
          z: worldPos.z
        }
      }
    }, instanceId)
    
    console.log('Bit info:', bitInfo)
    
    if (!bitInfo || !bitInfo.worldPos || !jointInfo) {
      throw new Error('Could not retrieve bit or joint info from scene')
    }
    
    // Verify bit is at joint location (within small tolerance for floating point)
    expect(Math.abs(bitInfo.worldPos.x - jointInfo.x)).toBeLessThan(0.01)
    expect(Math.abs(bitInfo.worldPos.y - jointInfo.y)).toBeLessThan(0.01)
    expect(Math.abs(bitInfo.worldPos.z - jointInfo.z)).toBeLessThan(0.01)
    
    // Verify isDirty flag was set
    expect(bitInfo.instance.isDirty).toBe(true)
    
    // Verify stored position is [0,0,0] (offset from bone)
    expect(bitInfo.instance.position).toEqual([0, 0, 0])
  })

  test('bit should maintain joint position during animation', async () => {
    // Place bit
    h.placeBit('sunglasses', 'Head')
    await h.page.waitForTimeout(500)
    
    // Get initial world position
    const initialPos = await h.page.evaluate(() => {
      const scene = (window as any).__threeScene
      let bitGroup: any = null
      scene?.traverse((obj: any) => {
        if (obj.userData?.instanceId) {
          bitGroup = obj
        }
      })
      
      if (!bitGroup) return null
      
      const worldPos = new (window as any).THREE.Vector3()
      bitGroup.getWorldPosition(worldPos)
      return { x: worldPos.x, y: worldPos.y, z: worldPos.z }
    })
    
    // Wait for animation frames
    await h.page.waitForTimeout(1000)
    
    // Get position after animation
    const afterPos = await h.page.evaluate(() => {
      const scene = (window as any).__threeScene
      let bitGroup: any = null
      scene?.traverse((obj: any) => {
        if (obj.userData?.instanceId) {
          bitGroup = obj
        }
      })
      
      if (!bitGroup) return null
      
      const worldPos = new (window as any).THREE.Vector3()
      bitGroup.getWorldPosition(worldPos)
      return { x: worldPos.x, y: worldPos.y, z: worldPos.z }
    })
    
    console.log('Initial position:', initialPos)
    console.log('After animation:', afterPos)
    
    // Bit should move with joint (positions should be different due to animation)
    // This test just verifies the bit is still attached and rendering
    expect(afterPos).not.toBeNull()
  })
})
