import { test, expect } from '@playwright/test'

test.describe('Material Assignment', () => {
  test('should assign material to placed bit', async ({ page }) => {
    // Navigate to the app
    await page.goto('/')
    
    // Wait for the app to load
    await expect(page.locator('h2:has-text("Bit Library")')).toBeVisible()
    await expect(page.locator('h2:has-text("Properties")')).toBeVisible()
    
    // Click the Temporary category in Bit Library
    await page.locator('button:has-text("Temporary")').click()
    
    // Select a bit (Damaged Helmet)
    await page.locator('text=Damaged Helmet').click()
    
    // Verify placement mode is active (check for Cancel button in placement indicator)
    await expect(page.locator('button:has-text("Cancel")')).toBeVisible()
    
    // Wait for canvas to be ready and click on it to place the bit
    // We'll click in the center area where the skeleton should be
    const canvas = page.locator('canvas')
    await canvas.waitFor({ state: 'visible' })
    
    // Click on canvas to place bit (approximating head joint position)
    await canvas.click({ position: { x: 400, y: 300 } })
    
    // Wait a moment for the bit to be placed
    await page.waitForTimeout(1000)
    
    // Verify the bit appears in the Properties panel loaded bits list
    await expect(page.locator('.text-sm.text-white.font-medium:has-text("Damaged Helmet")')).toBeVisible()
    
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
