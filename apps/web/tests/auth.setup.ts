/**
 * Auth setup — run once before the full test suite to sign in and save
 * the browser storage state.  All tests in export-quality-debug.spec.ts
 * load this state so they skip the ~15-second sign-in flow.
 *
 * Triggered by the "setup" project in playwright.config.ts.
 */
import { test as setup } from '@playwright/test'
import { clerk } from '@clerk/testing/playwright'
import path from 'path'

export const STORAGE_STATE = path.resolve(__dirname, '.auth/user.json')

setup('authenticate', async ({ page }) => {
  // Long budget: sign-in + cold-start compilation of ExportQualityDebug (~12 min first run)
  setup.setTimeout(1_200_000) // 20 min

  await page.goto('/')
  await clerk.signIn({
    page,
    emailAddress: process.env.TEST_USER_EMAIL ?? 'hunkevinlee@gmail.com',
  })

  // Navigate to editor and wait for it to fully mount
  await page.goto('/editor')
  await page.waitForFunction(
    () => !!(window as any).__AVATAR_TEST_HELPERS__,
    undefined,
    { timeout: 120_000 },
  )

  // Pre-warm: open ExportQualityDebug so its large R3F/pipeline chunk compiles
  // now (once, server-cached) instead of during each test's beforeEach.
  // Best-effort — if it fails we still save auth state.
  try {
    await page.waitForFunction(
      () => !!document.querySelector('[data-testid="nav-menu-trigger"]'),
      undefined,
      { timeout: 30_000, polling: 250 },
    )
    const clicked = await page.evaluate(async () => {
      const trigger = document.querySelector(
        '[data-testid="nav-menu-trigger"]',
      ) as HTMLElement | null
      if (!trigger) return false
      trigger.click()
      await new Promise(r => setTimeout(r, 100))
      const item = document.querySelector(
        '[data-testid="menu-item-export-quality-debug"]',
      ) as HTMLElement | null
      if (!item) return false
      item.click()
      ;(window as any).__ar_devDebugPanelOpen = true
      return true
    })
    if (clicked) {
      // Wait up to 15 min for the chunk to compile and the panel to render
      await page.getByTestId('export-quality-debug-panel').waitFor({
        state: 'visible',
        timeout: 900_000,
      })
      console.log('[auth.setup] ExportQualityDebug pre-warm complete ✓')
    }
  } catch (e) {
    console.warn('[auth.setup] ExportQualityDebug pre-warm failed (non-fatal):', e)
  }

  await page.context().storageState({ path: STORAGE_STATE })
})