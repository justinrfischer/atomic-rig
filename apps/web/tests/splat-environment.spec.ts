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
    const consoleLogs: string[] = []
    page.on('console', msg => { if (msg.type() === 'log') consoleLogs.push(msg.text()) })

    await page.goto('/editor')
    await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForTimeout(5000)

    // With NEXT_PUBLIC_ASSET_CDN_URL unset, hasAssetCdn() is false, so the splat branch
    // must never mount and the loader must never run.
    const splatLogs = consoleLogs.filter(l =>
      l.includes('[useSplatLoader]') || l.includes('[SplatMesh]'))
    expect(splatLogs, `splat loader ran despite no CDN: ${splatLogs.join(' | ')}`).toHaveLength(0)
  })
})
