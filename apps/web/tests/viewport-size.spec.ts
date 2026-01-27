import { test, expect } from '@playwright/test'

test('Viewport canvas fills main area', async ({ page }, testInfo) => {
  await page.goto('/')

  // Wait for main app container
  await page.waitForSelector('div.w-screen', { state: 'visible', timeout: 10000 })

  // Give some time for client components to hydrate and canvas to appear
  await page.waitForTimeout(500)

  const canvasCount = await page.evaluate(() => document.querySelectorAll('canvas').length)

  if (canvasCount === 0) {
    await page.screenshot({ path: `test-results/viewport-no-canvas.png` })
    testInfo.attach('page-snapshot', { body: await page.content(), contentType: 'text/html' })
  }

  expect(canvasCount).toBeGreaterThan(0)

  const canvas = await page.waitForSelector('canvas', { state: 'visible', timeout: 10000 })
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()

  // Assert reasonable minimum size (desktop-like)
  expect(box!.width).toBeGreaterThan(400)
  expect(box!.height).toBeGreaterThan(300)
})
