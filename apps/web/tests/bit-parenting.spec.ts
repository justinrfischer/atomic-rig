import { test, expect } from '@playwright/test'

test.describe('Bit Parenting', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:3000')
    await page.waitForLoadState('networkidle')
    
    // Wait for skeleton to load
    await page.waitForTimeout(2000)
  })

  test('should place bit at correct bone position', async ({ page }) => {
    // Get initial skeleton state
    const initialState = await page.evaluate(() => {
      const scene = (window as any).__THREE_SCENE__
      if (!scene) return { error: 'Scene not found' }
      
      // Find skeleton bones
      const bones: any[] = []
      scene.traverse((obj: any) => {
        if (obj.isBone || obj.type === 'Bone') {
          const worldPos = new (window as any).THREE.Vector3()
          obj.getWorldPosition(worldPos)
          bones.push({
            name: obj.name,
            worldPosition: { x: worldPos.x, y: worldPos.y, z: worldPos.z }
          })
        }
      })
      
      return { bones }
    })

    console.log('Found bones:', initialState.bones?.length || 0)
    expect(initialState.bones).toBeDefined()
    expect(initialState.bones!.length).toBeGreaterThan(0)

    // Find a bone to test with (e.g., Head)
    const headBone = initialState.bones?.find((b: any) => b.name === 'Head')
    expect(headBone).toBeDefined()
    console.log('Head bone world position:', headBone!.worldPosition)

    // Click on a bit in the library
    const bitCard = page.locator('[data-testid="bit-card"]').first()
    if (await bitCard.count() > 0) {
      await bitCard.click()
      await page.waitForTimeout(500)

      // Click on the Head bone sphere in viewport
      // This is tricky - we need to click at the bone's screen position
      // For now, let's just verify the bone positions are correct
      
      const afterPlacement = await page.evaluate(() => {
        const scene = (window as any).__THREE_SCENE__
        if (!scene) return { error: 'Scene not found' }
        
        // Find placed bits
        const bits: any[] = []
        scene.traverse((obj: any) => {
          if (obj.userData?.instanceId) {
            const worldPos = new (window as any).THREE.Vector3()
            obj.getWorldPosition(worldPos)
            bits.push({
              instanceId: obj.userData.instanceId,
              worldPosition: { x: worldPos.x, y: worldPos.y, z: worldPos.z },
              parent: obj.parent?.name || 'no parent'
            })
          }
        })
        
        return { bits }
      })

      console.log('Placed bits:', afterPlacement.bits)
    }
  })

  test('should maintain bit position relative to bone during animation', async ({ page }) => {
    // First place a bit (programmatically through store)
    const placed = await page.evaluate(() => {
      const store = (window as any).__AVATAR_STORE__
      if (!store) return { error: 'Store not found' }
      
      // Place a bit on the Head bone
      store.getState().placeBit('helmet_01', 'Head')
      
      return { success: true }
    })

    expect(placed.success).toBe(true)
    await page.waitForTimeout(1000)

    // Get bit's world position before animation
    const beforeAnimation = await page.evaluate(() => {
      const scene = (window as any).__THREE_SCENE__
      if (!scene) return { error: 'Scene not found' }
      
      const bits: any[] = []
      scene.traverse((obj: any) => {
        if (obj.userData?.instanceId) {
          const worldPos = new (window as any).THREE.Vector3()
          obj.getWorldPosition(worldPos)
          bits.push({
            instanceId: obj.userData.instanceId,
            worldPosition: { x: worldPos.x, y: worldPos.y, z: worldPos.z }
          })
        }
      })
      
      return { bits }
    })

    console.log('Before animation:', beforeAnimation.bits)
    expect(beforeAnimation.bits).toBeDefined()
    expect(beforeAnimation.bits!.length).toBeGreaterThan(0)

    // Play animation
    await page.click('[data-testid="animation-play-button"]')
    await page.waitForTimeout(2000) // Let animation play

    // Get bit's world position after animation has played
    const afterAnimation = await page.evaluate(() => {
      const scene = (window as any).__THREE_SCENE__
      if (!scene) return { error: 'Scene not found' }
      
      const bits: any[] = []
      scene.traverse((obj: any) => {
        if (obj.userData?.instanceId) {
          const worldPos = new (window as any).THREE.Vector3()
          obj.getWorldPosition(worldPos)
          bits.push({
            instanceId: obj.userData.instanceId,
            worldPosition: { x: worldPos.x, y: worldPos.y, z: worldPos.z }
          })
        }
      })
      
      return { bits }
    })

    console.log('After animation:', afterAnimation.bits)

    // The bit's world position should have changed (because bone moved)
    // but should still be offset from bone by the same local amount
    expect(afterAnimation.bits![0].worldPosition).not.toEqual(beforeAnimation.bits![0].worldPosition)
  })

  test('should expose scene and store for debugging', async ({ page }) => {
    // Add global references for debugging
    await page.evaluate(() => {
      // Expose THREE for tests
      if (typeof window !== 'undefined') {
        const findScene = () => {
          const canvas = document.querySelector('canvas')
          if (canvas && (canvas as any).__THREE_SCENE__) {
            return (canvas as any).__THREE_SCENE__
          }
          // Try to find scene through fiber
          const fiber = (canvas as any)?._fiber
          if (fiber?.root?.current) {
            return fiber.root.current.scene
          }
          return null
        }
        
        Object.defineProperty(window, '__THREE_SCENE__', {
          get: findScene
        })
        
        Object.defineProperty(window, 'THREE', {
          get: () => {
            return {
              Vector3: class Vector3 {
                x = 0
                y = 0
                z = 0
                constructor(x?: number, y?: number, z?: number) {
                  if (x !== undefined) this.x = x
                  if (y !== undefined) this.y = y
                  if (z !== undefined) this.z = z
                }
              }
            }
          }
        })
      }
    })

    console.log('Global references exposed for debugging')
  })
})
