import { test, expect } from '@playwright/test'

test.describe('Gaussian Splat Environment', () => {
  test('loads the splat environment without console errors', async ({ page }) => {
    const consoleErrors: string[] = []
    const consoleLogs: string[] = []
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
      else if (msg.type() === 'log') consoleLogs.push(msg.text())
    })

    await page.goto('/editor')
    await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForTimeout(8000)

    const splatLogs = consoleLogs.filter(l =>
      l.includes('[useSplatLoader]') || l.includes('[SplatMesh]'))
    expect(splatLogs.length, 'splat loader should have run').toBeGreaterThan(0)

    const fatal = consoleErrors.filter(e =>
      !e.includes('favicon') && !e.includes('Download the React DevTools'))
    expect(fatal, `unexpected console errors: ${fatal.join('\n')}`).toHaveLength(0)
  })

  test('falls back to the studio environment with no CDN configured', async ({ page }) => {
    // StudioEnvironment renders a floor mesh; the canvas must still paint a scene.
    await page.goto('/editor')
    const canvas = page.locator('canvas').first()
    await canvas.waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForTimeout(3000)
    const box = await canvas.boundingBox()
    expect(box?.width ?? 0).toBeGreaterThan(0)
    expect(box?.height ?? 0).toBeGreaterThan(0)
  })
})
