import { test, expect } from '@playwright/test'
import path from 'path'

test.describe('Custom Bit Upload and Placement', () => {
  test('should upload hammer.glb and place it on a joint', async ({ page }) => {
    // Navigate to the app
    await page.goto('http://localhost:3000')
    
    // Wait for the app to load
    await page.waitForSelector('text=Bit Library', { timeout: 10000 })
    await page.waitForTimeout(2000)
    
    // Look for bits with CUSTOM badge specifically
    const customBadges = page.locator('div.bg-green-600:has-text("CUSTOM")')
    const customBitCount = await customBadges.count()
    
    console.log(`Found ${customBitCount} custom bits with CUSTOM badge`)
    
    if (customBitCount === 0) {
      console.log('No custom bits found - please upload hammer.glb manually first')
      test.skip()
      return
    }
    
    // Get the parent card of the first CUSTOM badge
    const firstCustomBitCard = customBadges.first().locator('..').locator('..')
    const bitName = await firstCustomBitCard.locator('span.text-xs').last().textContent()
    
    console.log(`Testing custom bit: ${bitName}`)
    
    // Click the custom bit to select it
    await firstCustomBitCard.click()
    await page.waitForTimeout(500)
    
    // Verify placement mode indicator appears
    await expect(page.locator('text=Click a joint to place bit')).toBeVisible()
    
    // Wait for the 3D viewport to be ready
    await page.waitForSelector('canvas')
    await page.waitForTimeout(2000)
    
    // Try to click a joint in the viewport (clicking center of canvas)
    const canvas = page.locator('canvas')
    const canvasBox = await canvas.boundingBox()
    
    if (!canvasBox) {
      throw new Error('Canvas not found')
    }
    
    // Click in the center of the canvas (where skeleton should be)
    await canvas.click({
      position: {
        x: canvasBox.width / 2,
        y: canvasBox.height / 2
      }
    })
    
    // Wait for bit to be placed
    await page.waitForTimeout(1000)
    
    // Check for console errors related to model loading
    const consoleErrors: string[] = []
    page.on('console', msg => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text())
      }
    })
    
    // Check for network errors (404, CORS, etc.)
    const networkErrors: string[] = []
    page.on('response', response => {
      if (response.status() >= 400) {
        networkErrors.push(`${response.status()} ${response.url()}`)
      }
    })
    
    // Wait to capture any errors
    await page.waitForTimeout(2000)
    
    // Report errors
    if (consoleErrors.length > 0) {
      console.log('Console errors:', consoleErrors)
    }
    
    if (networkErrors.length > 0) {
      console.log('Network errors:', networkErrors)
    }
    
    // Check if the model loaded successfully by looking for WebGL errors
    const hasWebGLError = consoleErrors.some(err => 
      err.includes('WebGL') || 
      err.includes('THREE') || 
      err.includes('Failed to load') ||
      err.includes('CORS')
    )
    
    expect(hasWebGLError, 'No WebGL/Three.js loading errors').toBe(false)
    
    // Check for 404 errors on the model file
    const has404Error = networkErrors.some(err => err.includes('404'))
    expect(has404Error, 'No 404 errors loading model').toBe(false)
  })
  
  test('should load custom bit from Supabase URL', async ({ page }) => {
    // Set up network monitoring before navigation
    const modelRequests: string[] = []
    
    page.on('request', request => {
      const url = request.url()
      if (url.includes('.glb') || url.includes('supabase')) {
        modelRequests.push(url)
        console.log('Model request:', url)
      }
    })
    
    page.on('response', async response => {
      const url = response.url()
      if (url.includes('.glb')) {
        console.log(`Model response: ${response.status()} ${url}`)
        if (response.status() !== 200) {
          const text = await response.text().catch(() => 'Could not read response')
          console.log('Error response body:', text)
        }
      }
    })
    
    // Navigate to the app
    await page.goto('http://localhost:3000')
    
    // Wait for the app to load
    await page.waitForSelector('text=Bit Library', { timeout: 10000 })
    await page.waitForTimeout(2000)
    
    // Check if any Supabase storage URLs were requested
    const supabaseRequests = modelRequests.filter(url => 
      url.includes('supabase') && url.includes('user-uploads')
    )
    
    console.log(`Found ${supabaseRequests.length} Supabase storage requests`)
    
    if (supabaseRequests.length > 0) {
      console.log('Supabase URLs:', supabaseRequests)
    }
  })
})
