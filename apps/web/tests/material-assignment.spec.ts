import { test, expect } from '@playwright/test'

test.describe('Material Assignment', () => {
  test('should assign material to placed bit', async ({ page }) => {
    // Navigate to the app
    await page.goto('/')
    
    // Wait for the app to load - check for key UI elements
    await expect(page.locator('h2:has-text("Bit Library")')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('h2:has-text("Properties")')).toBeVisible()
    
    // Wait for canvas to be ready
    const canvas = page.locator('canvas')
    await page.waitForSelector('canvas', { timeout: 15000 })
    
    // Give WebGL time to initialize
    await page.waitForTimeout(3000)
    
    // Use programmatic bit placement (test helper)
    // This is more reliable than trying to click on small 3D spheres
    const placementResult = await page.evaluate(() => {
      try {
        const bitId = 'damaged-helmet' // Correct bit ID from bitCatalog
        const jointId = 'head' // From skeleton
        if (typeof (window as any).__TEST_PLACE_BIT__ === 'function') {
          ;(window as any).__TEST_PLACE_BIT__(bitId, jointId)
          return { success: true, message: 'Bit placed' }
        } else {
          return { success: false, message: 'Test helper not found' }
        }
      } catch (error) {
        return { success: false, message: (error as Error).message }
      }
    })
    
    console.log('Placement result:', placementResult)
    
    // Wait for bit to be placed
    await page.waitForTimeout(1000)
    
    // Verify the bit appears in the Properties panel loaded bits list
    await expect(page.locator('.text-sm.text-white.font-medium:has-text("Damaged Helmet")')).toBeVisible({ timeout: 5000 })
    
    // Click on the placed bit to select it
    await page.locator('.text-sm.text-white.font-medium:has-text("Damaged Helmet")').click()
    
    // Verify material selector is visible
    await expect(page.locator('label:has-text("Select Material")')).toBeVisible()
    
    // Get the material select dropdown
    const materialSelect = page.locator('select').filter({ hasText: 'Default (Original)' })
    await expect(materialSelect).toBeVisible()
    
    // Change material to Chrome
    await materialSelect.selectOption('chrome')
    
    // Verify the material was updated in the bit's display
    await expect(page.locator('text=Material: Chrome')).toBeVisible()
    
    // Verify material description is shown
    await expect(page.locator('text=Highly reflective chrome')).toBeVisible()
    
    // Change material to Glossy Red
    await materialSelect.selectOption('glossy-red')
    await expect(page.locator('text=Material: Glossy Red')).toBeVisible()
    
    // Change back to Default
    await materialSelect.selectOption('default')
    await expect(page.locator('text=Material: Default (Original)')).toBeVisible()
  })
})
