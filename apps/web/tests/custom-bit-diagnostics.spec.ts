import { test } from '@playwright/test'

test.describe('Custom Bit Diagnostics', () => {
  test('check what bits are loaded', async ({ page }) => {
    // Navigate to the app
    await page.goto('http://localhost:3000')
    
    // Wait for the app to load
    await page.waitForSelector('text=Bit Library', { timeout: 10000 })
    await page.waitForTimeout(3000)
    
    // Get all bit cards
    const bitCards = page.locator('.aspect-square.bg-gray-800')
    const bitCount = await bitCards.count()
    
    console.log(`\n========== BIT LIBRARY DIAGNOSTICS ==========`)
    console.log(`Total bits in library: ${bitCount}`)
    
    // Check each bit
    for (let i = 0; i < bitCount; i++) {
      const card = bitCards.nth(i)
      const name = await card.locator('span.text-xs').last().textContent()
      const hasCustomBadge = await card.locator('div.bg-green-600').count() > 0
      
      console.log(`Bit ${i + 1}: "${name}" - Custom: ${hasCustomBadge}`)
    }
    
    // Check API response
    const apiResponse = await page.request.get('http://localhost:3000/api/user-bits')
    const apiData = await apiResponse.json()
    
    console.log(`\n========== API RESPONSE ==========`)
    console.log('API Status:', apiResponse.status())
    console.log('Custom bits from API:', JSON.stringify(apiData, null, 2))
    
    // Check console for errors
    const logs: string[] = []
    page.on('console', msg => {
      if (msg.type() === 'error' || msg.type() === 'warning') {
        logs.push(`[${msg.type()}] ${msg.text()}`)
      }
    })
    
    await page.waitForTimeout(2000)
    
    if (logs.length > 0) {
      console.log(`\n========== CONSOLE LOGS ==========`)
      logs.forEach(log => console.log(log))
    }
    
    console.log(`\n========================================\n`)
  })
})
