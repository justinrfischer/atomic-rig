import { test, expect } from '@playwright/test'

test.describe('Gaussian Splat Environment', () => {
  test('requests the splat asset when a CDN is configured', async ({ page }) => {
    const plyRequests: string[] = []
    page.on('request', r => { if (r.url().includes('.ply')) plyRequests.push(r.url()) })

    await page.goto('/editor')
    await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForTimeout(8000)

    test.skip(!process.env.NEXT_PUBLIC_ASSET_CDN_URL,
      'no asset CDN configured; the studio fallback renders instead')

    expect(plyRequests, 'expected a .ply request when a CDN is configured').not.toHaveLength(0)
  })

  test('does not request a splat when no CDN is configured', async ({ page }) => {
    test.skip(!!process.env.NEXT_PUBLIC_ASSET_CDN_URL,
      'a CDN is configured; the splat path is exercised by the other test')

    const plyRequests: string[] = []
    page.on('request', r => { if (r.url().includes('.ply')) plyRequests.push(r.url()) })

    await page.goto('/editor')
    await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForTimeout(5000)

    expect(plyRequests, `splat requested despite no CDN: ${plyRequests.join(' | ')}`)
      .toHaveLength(0)
  })
})
