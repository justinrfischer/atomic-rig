import { test, expect } from '@playwright/test'

test.describe('Gaussian Splat Environment', () => {
  test('should load splat environment without errors', async ({ page }) => {
    const consoleErrors: string[] = []
    const consoleWarnings: string[] = []
    const consoleLogs: string[] = []
    
    // Capture console messages
    page.on('console', msg => {
      const text = msg.text()
      if (msg.type() === 'error') {
        consoleErrors.push(text)
      } else if (msg.type() === 'warning') {
        consoleWarnings.push(text)
      } else if (msg.type() === 'log') {
        consoleLogs.push(text)
      }
    })
    
    await page.goto('/')
    
    // Wait for canvas to be visible
    const canvas = page.locator('canvas').first()
    await canvas.waitFor({ state: 'visible', timeout: 10000 })
    
    // Wait for scene initialization and splat loading
    await page.waitForTimeout(5000)
    
    // Look for splat loader console messages
    const splatLoaderLogs = consoleLogs.filter(log => 
      log.includes('[useSplatLoader]') || 
      log.includes('[SplatMesh]')
    )
    
    console.log('Splat loader logs:', splatLoaderLogs)
    
    // Check that splat loader attempted to load
    const loadingLog = splatLoaderLogs.find(log => 
      log.includes('Loading splat file') || log.includes('Loading from cache')
    )
    expect(loadingLog).toBeTruthy()
    
    // Check for successful load
    const successLog = splatLoaderLogs.find(log => 
      log.includes('Splat loaded successfully') || log.includes('Rendering')
    )
    expect(successLog).toBeTruthy()
    
    // Check for splat-specific errors
    const splatErrors = consoleErrors.filter(err => 
      err.toLowerCase().includes('splat') || 
      err.toLowerCase().includes('.ply')
    )
    
    console.log('Console errors:', consoleErrors)
    console.log('Splat errors:', splatErrors)
    
    expect(splatErrors.length).toBe(0)
  })
  
  test('should render splat with environment toggle', async ({ page }) => {
    await page.goto('/')
    
    const canvas = page.locator('canvas').first()
    await canvas.waitFor({ state: 'visible', timeout: 10000 })
    
    // Wait for initial load
    await page.waitForTimeout(3000)
    
    // Find environment toggle button
    const envButton = page.getByRole('button', { name: 'Environment' })
    await expect(envButton).toBeVisible()
    
    // Environment should be on by default
    await expect(envButton).toHaveClass(/bg-blue-600/)
    
    // Toggle environment off
    await envButton.click()
    await page.waitForTimeout(500)
    await expect(envButton).toHaveClass(/bg-gray-700/)
    
    // Toggle back on
    await envButton.click()
    await page.waitForTimeout(500)
    await expect(envButton).toHaveClass(/bg-blue-600/)
    
    // Wait a bit to ensure splat reloads
    await page.waitForTimeout(2000)
  })
  
  test('should not crash with splat in scene', async ({ page }) => {
    const pageErrors: Error[] = []
    page.on('pageerror', error => {
      pageErrors.push(error)
    })
    
    await page.goto('/')
    
    const canvas = page.locator('canvas').first()
    await canvas.waitFor({ state: 'visible', timeout: 10000 })
    
    // Wait for full initialization
    await page.waitForTimeout(5000)
    
    // Interact with the viewport
    // Drag to rotate camera
    await canvas.hover()
    await page.mouse.down()
    await page.mouse.move(100, 100)
    await page.mouse.up()
    
    await page.waitForTimeout(1000)
    
    // Check canvas is still rendering
    const hasWebGL = await page.evaluate(() => {
      const canvas = document.querySelector('canvas')
      if (!canvas) return false
      
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
      return gl !== null && !gl.isContextLost()
    })
    
    expect(hasWebGL).toBe(true)
    
    // Check for page errors
    console.log('Page errors:', pageErrors)
    expect(pageErrors.length).toBe(0)
  })
  
  test('should verify splat file exists', async ({ page }) => {
    // Use fetch API to check if file exists instead of navigating to it
    const fileExists = await page.evaluate(async () => {
      try {
        const response = await fetch('/models/environment/robo_room_scene.ply', { method: 'HEAD' })
        return {
          ok: response.ok,
          status: response.status,
          contentLength: response.headers.get('content-length')
        }
      } catch (error) {
        return { ok: false, status: 0, contentLength: null }
      }
    })
    
    expect(fileExists.ok).toBe(true)
    expect(fileExists.status).toBe(200)
    
    // Check file size (should be substantial for a splat file)
    if (fileExists.contentLength) {
      const fileSize = parseInt(fileExists.contentLength)
      console.log('Splat file size:', fileSize, 'bytes')
      expect(fileSize).toBeGreaterThan(1000) // Should be at least 1KB
    }
  })
})
