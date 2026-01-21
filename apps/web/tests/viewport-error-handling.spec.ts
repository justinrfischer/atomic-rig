import { test, expect } from '@playwright/test'

test.describe('Viewport Error Handling', () => {
  test('should not show THREE.WebGLRenderer context lost error', async ({ page }) => {
    const webglErrors: string[] = []
    
    page.on('console', msg => {
      const text = msg.text()
      if (msg.type() === 'error' && 
          (text.includes('THREE.WebGLRenderer') || 
           text.includes('Context Lost'))) {
        webglErrors.push(text)
      }
    })
    
    await page.goto('/')
    
    // Wait for initial load
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(3000)
    
    console.log('WebGL errors found:', webglErrors)
    expect(webglErrors.length).toBe(0)
  })
  
  test('should handle canvas resize without errors', async ({ page }) => {
    const errors: string[] = []
    
    page.on('console', msg => {
      if (msg.type() === 'error') {
        errors.push(msg.text())
      }
    })
    
    await page.goto('/')
    await page.waitForTimeout(2000)
    
    // Resize viewport
    await page.setViewportSize({ width: 1200, height: 800 })
    await page.waitForTimeout(500)
    
    await page.setViewportSize({ width: 800, height: 600 })
    await page.waitForTimeout(500)
    
    const contextErrors = errors.filter(e => e.toLowerCase().includes('context'))
    expect(contextErrors.length).toBe(0)
  })
  
  test('should maintain WebGL context after navigation', async ({ page }) => {
    await page.goto('/')
    await page.waitForTimeout(2000)
    
    // Navigate to avatars and back
    await page.click('a:has-text("My Avatars")')
    await page.waitForTimeout(1000)
    
    await page.goBack()
    await page.waitForTimeout(2000)
    
    const canvas = page.locator('canvas')
    await expect(canvas).toBeVisible()
    
    const hasContext = await page.evaluate(() => {
      const canvas = document.querySelector('canvas')
      if (!canvas) return false
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
      return gl !== null && !gl.isContextLost()
    })
    
    expect(hasContext).toBe(true)
  })
})
