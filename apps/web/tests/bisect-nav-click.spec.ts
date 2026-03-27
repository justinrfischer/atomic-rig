/**
 * BISECT DIAGNOSTIC — nav menu click
 *
 * Goal: isolate exactly why the nav-menu-dropdown does not become
 * visible after clicking the nav-menu-trigger button.
 *
 * Each test in this file tests ONE specific hypothesis.
 * Run with:
 *   npx playwright test tests/bisect-nav-click.spec.ts --project=chromium-auth --workers=1
 */
import { test, expect, type Page } from '@playwright/test'

async function waitForEditorMounted(page: Page) {
  await page.waitForFunction(
    () => !!(window as any).__AVATAR_TEST_HELPERS__,
    undefined,
    { timeout: 60_000 }
  )
}

// ---------------------------------------------------------------------------
// BISECT 1 — Does btn.click() trigger React's onClick at all?
// ---------------------------------------------------------------------------
test('BISECT-1: native btn.click() opens dropdown synchronously', async ({ page }) => {
  // No bits, no complexity — just load the editor and measure the click response.
  test.setTimeout(120_000)

  await page.goto('/editor')
  await waitForEditorMounted(page)

  // Allow a moment for React hydration to fully complete
  await page.waitForTimeout(2_000)

  const result = await page.evaluate(async () => {
    const btn = document.querySelector(
      '[data-testid="nav-menu-trigger"]'
    ) as HTMLElement | null
    if (!btn) return { stage: 'no-btn' }

    const beforeClick = !!document.querySelector('[data-testid="nav-menu-dropdown"]')

    // native .click() — fires a trusted MouseEvent + bubbles through React root
    btn.click()

    // React 18 flushes discrete events synchronously, but let's also
    // let microtasks drain before we check the DOM.
    await Promise.resolve()
    const after0ms = !!document.querySelector('[data-testid="nav-menu-dropdown"]')

    await new Promise(r => setTimeout(r, 50))
    const after50ms = !!document.querySelector('[data-testid="nav-menu-dropdown"]')

    await new Promise(r => setTimeout(r, 500))
    const after500ms = !!document.querySelector('[data-testid="nav-menu-dropdown"]')

    return { stage: 'done', beforeClick, after0ms, after50ms, after500ms }
  })

  console.log('BISECT-1 result:', JSON.stringify(result))

  // If this assertion fails, btn.click() does NOT open the menu at all.
  expect(result).toMatchObject({ stage: 'done', after500ms: true })
})

// ---------------------------------------------------------------------------
// BISECT 2 — Does Playwright locator.click({ force:true }) work?
// ---------------------------------------------------------------------------
test('BISECT-2: locator.click force:true opens dropdown', async ({ page }) => {
  test.setTimeout(120_000)

  await page.goto('/editor')
  await waitForEditorMounted(page)
  await page.waitForTimeout(2_000)

  // Playwright's native click — force:true bypasses actionability.
  // We give it 30s to complete the click action itself.
  await page.locator('[data-testid="nav-menu-trigger"]').first().click({
    force: true,
    timeout: 30_000,
  })

  // If click completes, check dropdown within 5s
  const visible = await page
    .getByTestId('nav-menu-dropdown')
    .first()
    .waitFor({ state: 'visible', timeout: 5_000 })
    .then(() => true)
    .catch(() => false)

  console.log('BISECT-2: dropdown visible after force click =', visible)
  expect(visible).toBe(true)
})

// ---------------------------------------------------------------------------
// BISECT 3 — Does React state update via direct store bypass work?
//   We forcibly set `isOpen` on the NavMenu via React internals.
// ---------------------------------------------------------------------------
test('BISECT-3: set React state directly via fiber', async ({ page }) => {
  test.setTimeout(120_000)

  await page.goto('/editor')
  await waitForEditorMounted(page)
  await page.waitForTimeout(2_000)

  const result = await page.evaluate(() => {
    const btn = document.querySelector(
      '[data-testid="nav-menu-trigger"]'
    ) as HTMLElement | null
    if (!btn) return 'no-btn'

    // Walk the React fiber to find the component instance and trigger setState
    // React 18 stores fiber on __reactFiber$xxxx or _reactInternals
    const fiberKey = Object.keys(btn).find(
      k => k.startsWith('__reactFiber') || k.startsWith('__reactInternalInstance')
    )
    if (!fiberKey) return 'no-fiber'

    return `fiber-key=${fiberKey}`
  })

  console.log('BISECT-3 fiber info:', result)

  // If we can find the fiber, we know React is hydrated on this element
  expect(result).toMatch(/fiber-key=/)
})

// ---------------------------------------------------------------------------
// BISECT 4 — Does the dropdown appear at ALL if we wait long enough?
//   Use waitForFunction (polling) instead of locator.waitFor.
// ---------------------------------------------------------------------------
test('BISECT-4: dropdown appears via waitForFunction after btn.click()', async ({ page }) => {
  test.setTimeout(120_000)

  await page.goto('/editor')
  await waitForEditorMounted(page)
  await page.waitForTimeout(2_000)

  // Click
  await page.evaluate(() => {
    const btn = document.querySelector(
      '[data-testid="nav-menu-trigger"]'
    ) as HTMLElement | null
    btn?.click()
  })

  // Poll every 100ms up to 10s — avoids any locator state machine issues
  const appeared = await page
    .waitForFunction(
      () => !!document.querySelector('[data-testid="nav-menu-dropdown"]'),
      undefined,
      { timeout: 10_000, polling: 100 }
    )
    .then(() => true)
    .catch(() => false)

  console.log('BISECT-4: dropdown appeared via waitForFunction =', appeared)
  expect(appeared).toBe(true)
})
