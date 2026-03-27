import { test, expect, type Page } from '@playwright/test'

async function gotoEditor(page: Page) {
  await page.goto('/editor')
}

async function waitForEditorReady(page: Page) {
  await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__, { timeout: 60_000 })
  await page.waitForFunction(
    () => !Array.from(document.querySelectorAll('button'))
      .some(b => b.textContent?.includes('Compiling')),
    { timeout: 30_000 }
  ).catch(() => {})
}

test('DIAG: nav-menu-trigger visibility after bit load', async ({ page }) => {
  await gotoEditor(page)
  await waitForEditorReady(page)

  await page.evaluate(() => {
    const h = (window as any).__AVATAR_TEST_HELPERS__
    h.clearStore()
    h.placeBit('avocado', 'Head')
  })
  await page.evaluate(() =>
    (window as any).__AVATAR_TEST_HELPERS__.waitForBitMeshInScene(1, 15_000)
  )

  // Diagnostics
  const info = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="nav-menu-trigger"]')
    if (!el) return { found: false }
    const rect = (el as HTMLElement).getBoundingClientRect()
    const styles = window.getComputedStyle(el)
    return {
      found: true,
      boundingBox: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
      display: styles.display,
      visibility: styles.visibility,
      opacity: styles.opacity,
      pointerEvents: styles.pointerEvents,
    }
  })
  console.log('DIAG nav-menu-trigger:', JSON.stringify(info))

  const trigger = page.getByTestId('nav-menu-trigger').first()
  const isVisible = await trigger.isVisible()
  console.log('DIAG isVisible:', isVisible)

  expect(isVisible).toBe(true)
  await trigger.click({ force: true })
  await page.getByTestId('nav-menu-dropdown').first().waitFor({ state: 'visible', timeout: 10_000 })
  console.log('DIAG: dropdown opened successfully')
})
