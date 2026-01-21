import { test, expect } from '@playwright/test'

test.describe('Viewport Initialization', () => {
  test('should initialize 3D viewport without errors', async ({ page }) => {
    const consoleErrors: string[] = []
    const consoleWarnings: string[] = []
    
    // Capture console errors and warnings
    page.on('console', msg => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text())
      } else if (msg.type() === 'warning') {
        consoleWarnings.push(msg.text())
      }
    })
    
    await page.goto('/')
    
    // Wait for canvas to be visible
    const canvas = page.locator('canvas')
    await canvas.waitFor({ state: 'visible', timeout: 10000 })
    
    // Wait for WebGL initialization
    await page.waitForTimeout(3000)
    
    // Check for WebGL context
    const hasWebGL = await page.evaluate(() => {
      const canvas = document.querySelector('canvas')
      if (!canvas) return false
      
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
      return gl !== null
    })
    
    expect(hasWebGL).toBe(true)
    
    // Check for context lost errors
    const contextLostErrors = consoleErrors.filter(err => 
      err.toLowerCase().includes('context lost') || 
      err.toLowerCase().includes('webgl')
    )
    
    console.log('Console errors:', consoleErrors)
    console.log('Console warnings:', consoleWarnings)
    console.log('Context lost errors:', contextLostErrors)
    
    expect(contextLostErrors.length).toBe(0)
  })
  
  test('should load skeleton joints', async ({ page }) => {
    await page.goto('/')
    
    const canvas = page.locator('canvas')
    await canvas.waitFor({ state: 'visible', timeout: 10000 })
    await page.waitForTimeout(2000)
    
    // Check that skeleton is rendered (viewport controls should be visible)
    await expect(page.locator('button:has-text("Skeleton")')).toBeVisible()
    await expect(page.locator('button:has-text("Environment")')).toBeVisible()
  })
  
  test('should handle rapid reloads without context loss', async ({ page }) => {
    const errors: string[] = []
    
    page.on('console', msg => {
      if (msg.type() === 'error' && msg.text().toLowerCase().includes('context')) {
        errors.push(msg.text())
      }
    })
    
    // Load page multiple times quickly
    for (let i = 0; i < 3; i++) {
      await page.goto('/')
      await page.waitForTimeout(1000)
    }
    
    const canvas = page.locator('canvas')
    await canvas.waitFor({ state: 'visible', timeout: 10000 })
    
    await page.waitForTimeout(2000)
    
    console.log('Errors after rapid reloads:', errors)
    expect(errors.length).toBe(0)
  })
  
  test('should recover from page visibility change', async ({ page }) => {
    await page.goto('/')
    
    const canvas = page.locator('canvas')
    await canvas.waitFor({ state: 'visible', timeout: 10000 })
    await page.waitForTimeout(2000)
    
    // Simulate tab visibility change
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    
    await page.waitForTimeout(1000)
    
    // Canvas should still be visible and functional
    await expect(canvas).toBeVisible()
    
    const canvasWorking = await page.evaluate(() => {
      const canvas = document.querySelector('canvas')
      if (!canvas) return false
      return canvas.width > 0 && canvas.height > 0
    })
    
    expect(canvasWorking).toBe(true)
  })
})
