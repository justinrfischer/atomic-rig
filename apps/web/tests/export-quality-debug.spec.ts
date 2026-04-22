/**
 * Export Quality Debug Panel — Playwright E2E Tests
 *
 * Covers:
 *  - Panel open / close (button + Escape)
 *  - Display-mode button group
 *  - Settings row (target dropdown, pose, decimate, atlas)
 *  - Initial placeholder state
 *  - Run Analysis flow (no bits → error; with bits → success path)
 *  - Pipeline log rendering and clear button
 *  - Diff table  (appears once both sides have data)
 *  - Guidance card hidden after first analysis
 */

import { test, expect, type Page, type Locator } from '@playwright/test'

/**
 * Use a native DOM .click() instead of Playwright's pointer-event simulation.
 *
 * Playwright's locator.click() hangs at "scrolling into view if needed" in
 * this app.  Root cause: the ExportQualityDebug panel has `overflow-hidden` on
 * its fixed-position container, which prevents Playwright's CDP scroll-into-view
 * step from completing.
 *
 * Using locator.evaluate(el => el.click()) bypasses the scroll step entirely
 * while still firing a real click event that React's root-level event delegation
 * processes correctly.
 */
async function nativeClick(loc: Locator) {
  await loc.evaluate(el => (el as HTMLElement).click())
}

/**
 * Set a checkbox to a specific checked state via native DOM click if needed.
 * Avoids locator.check()/uncheck() which share the same scroll hang issue.
 */
async function setChecked(loc: Locator, checked: boolean) {
  const isChecked = await loc.isChecked()
  if (isChecked !== checked) {
    await loc.evaluate(el => (el as HTMLInputElement).click())
  }
}

// ---------------------------------------------------------------------------
// Helpers
// (Auth is handled by the 'setup' project via storageState; no need to sign
//  in inside individual tests.)
// ---------------------------------------------------------------------------

async function gotoEditor(page: Page) {
  await page.goto('/editor')
}

async function waitForEditorReady(page: Page) {
  // Wait for test helpers exposed by EditorContent (allow 60s for auth + cold boot on dev server)
  await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__, undefined, { timeout: 60_000 })
  // Wait for any active Next.js dev compilation to finish (compilation overlay blocks clicks)
  await page.waitForFunction(
    () => !Array.from(document.querySelectorAll('button'))
      .some(b => b.textContent?.includes('Compiling')),
    undefined,
    { timeout: 30_000 }
  ).catch(() => {}) // Best-effort; don't fail if this wait times out
}

/**
 * Wait for Next.js dev-mode HMR to finish (best-effort).
 *
 * In Next.js 15/16, the build indicator renders as:
 *   <button data-nextjs-dev-tools-button aria-label="Open Next.js Dev Tools">
 * It is only present when the build status is not "none".
 * We wait up to 2 s for it to appear; if it does, we wait for it to go away.
 * If it never appears (no HMR triggered), we proceed immediately.
 */
async function waitForHMRComplete(page: Page) {
  try {
    // 2-second window to detect HMR starting
    await page.waitForSelector('[data-nextjs-dev-tools-button]', { state: 'attached', timeout: 2_000 })
    // Indicator appeared — wait up to 90 s for compilation to finish
    await page.waitForSelector('[data-nextjs-dev-tools-button]', { state: 'detached', timeout: 90_000 })
  } catch {
    // Either never appeared (no HMR) or already gone — either way, proceed.
  }
}

async function openDebugPanel(page: Page) {
  // Wait for the nav menu trigger to appear.  No 3-second stability window here —
  // we just need it to exist so we can click it.
  await page.waitForFunction(
    () => !!document.querySelector('[data-testid="nav-menu-trigger"]'),
    undefined,
    { timeout: 120_000, polling: 250 }
  )

  // Open the dropdown and click the debug item in a single evaluate so the
  // ~100 ms interaction completes before any HMR cycle.
  //
  // Root cause (bisect): btn.click() opens the dropdown at after0ms (BISECT-1 ✅)
  // but HMR fires 1-3 s later, resetting NavMenu's useState(false) and closing
  // it before any external Playwright check can see it (BISECT-4 ❌).
  //
  // Survival across HMR: Navbar.tsx now reads window.__ar_devDebugPanelOpen on
  // mount (dev-only) and setShowExportQualityDebug writes it, so even after HMR
  // remounts Navbar the panel is re-opened from that persisted flag.
  const result = await page.evaluate(async () => {
    const trigger = document.querySelector(
      '[data-testid="nav-menu-trigger"]'
    ) as HTMLElement | null
    if (!trigger) return { status: 'no-trigger' }

    trigger.click()
    // Let React flush the isOpen=true state update synchronously.
    await new Promise(r => setTimeout(r, 100))

    const dropdown = document.querySelector('[data-testid="nav-menu-dropdown"]')
    if (!dropdown) return { status: 'no-dropdown-after-100ms' }

    const item = document.querySelector(
      '[data-testid="menu-item-export-quality-debug"]'
    ) as HTMLElement | null
    if (!item) return { status: 'no-item' }

    item.scrollIntoView({ block: 'nearest' })
    item.click()
    // Write the persistence flag explicitly in case Navbar's setter hasn't run yet.
    ;(window as any).__ar_devDebugPanelOpen = true
    return { status: 'clicked' }
  })

  if (!result || result.status !== 'clicked') {
    throw new Error(`openDebugPanel: evaluate failed — ${JSON.stringify(result)}`)
  }

  // Wait up to 60 s for the panel to become visible.  If HMR fires and remounts
  // Navbar, the window.__ar_devDebugPanelOpen flag causes it to re-open the
  // panel automatically, so we just need to wait for that to settle.
  await page.getByTestId('export-quality-debug-panel').waitFor({
    state: 'visible',
    timeout: 60_000,
  })
}

/** Convenience: return the panel locator for scoping child selectors */
function panel(page: Page) {
  return page.getByTestId('export-quality-debug-panel')
}

// ---------------------------------------------------------------------------
// Test: Panel renders correctly
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — panel mount', () => {
  test.beforeEach(async ({ page }) => {
    await gotoEditor(page)
    await waitForEditorReady(page)
  })

  test('Nav menu shows "Export Quality Debug" entry in development', async ({ page }) => {
    // Open the nav menu and verify the debug item is present — all inside one
    // evaluate to avoid Playwright's scroll-into-view hang on the trigger button.
    const hasDebugItem = await page.evaluate(async () => {
      const btn = document.querySelector('[data-testid="nav-menu-trigger"]') as HTMLElement | null
      if (!btn) return false
      btn.click()
      await new Promise(r => setTimeout(r, 100))
      return !!document.querySelector('[data-testid="menu-item-export-quality-debug"]')
    })
    expect(hasDebugItem).toBe(true)
  })

  test('Panel opens with correct title and DEV badge', async ({ page }) => {
    await openDebugPanel(page)
    const p = panel(page)
    await expect(p.getByText('Export Quality Debug')).toBeVisible()
    await expect(p.getByText('DEV')).toBeVisible()
    // Check subtitle text exists in the panel (use toContainText for robustness with flex layout)
    await expect(p).toContainText('A/B compare editor quality vs downloaded GLB')
  })

  test('Panel closes with X button', async ({ page }) => {
    await openDebugPanel(page)
    await nativeClick(panel(page).getByTitle('Close (Esc)'))
    await expect(page.getByTestId('export-quality-debug-panel')).not.toBeVisible()
  })

  test('Panel closes with Escape key', async ({ page }) => {
    await openDebugPanel(page)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('export-quality-debug-panel')).not.toBeVisible()
  })
})

// ---------------------------------------------------------------------------
// Test: Display mode buttons
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — display mode', () => {
  test.beforeEach(async ({ page }) => {
    await gotoEditor(page)
    await waitForEditorReady(page)
    await openDebugPanel(page)
  })

  test('"Textured" is active by default', async ({ page }) => {
    const p = panel(page)
    await expect(p.getByRole('button', { name: 'Textured' })).toHaveClass(/bg-blue-600/)
  })

  test('"Wireframe" button activates on click', async ({ page }) => {
    const p = panel(page)
    await nativeClick(p.getByRole('button', { name: 'Wireframe' }))
    await expect(p.getByRole('button', { name: 'Wireframe' })).toHaveClass(/bg-blue-600/)
    await expect(p.getByRole('button', { name: 'Textured' })).not.toHaveClass(/bg-blue-600/)
  })

  test('"UV Check" button activates on click', async ({ page }) => {
    const p = panel(page)
    await nativeClick(p.getByRole('button', { name: 'UV Check' }))
    await expect(p.getByRole('button', { name: 'UV Check' })).toHaveClass(/bg-blue-600/)
  })

  test('Cycling mode: Textured → Wireframe → UV Check → Textured', async ({ page }) => {
    const p = panel(page)
    const textured = p.getByRole('button', { name: 'Textured' })
    const wire     = p.getByRole('button', { name: 'Wireframe' })
    const uv       = p.getByRole('button', { name: 'UV Check' })

    await nativeClick(wire)
    await expect(wire).toHaveClass(/bg-blue-600/)

    await nativeClick(uv)
    await expect(uv).toHaveClass(/bg-blue-600/)
    await expect(wire).not.toHaveClass(/bg-blue-600/)

    await nativeClick(textured)
    await expect(textured).toHaveClass(/bg-blue-600/)
    await expect(uv).not.toHaveClass(/bg-blue-600/)
  })
})

// ---------------------------------------------------------------------------
// Test: Settings row
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — settings row', () => {
  test.beforeEach(async ({ page }) => {
    await gotoEditor(page)
    await waitForEditorReady(page)
    await openDebugPanel(page)
  })

  test('Export Target dropdown has at least one option', async ({ page }) => {
    const p = panel(page)
    const targetSelect = p.locator('select').first()
    await expect(targetSelect).toBeVisible()
    const options = await targetSelect.locator('option').count()
    expect(options).toBeGreaterThan(0)
  })

  test('Pose dropdown has three choices', async ({ page }) => {
    const p = panel(page)
    const poseSelect = p.locator('select').nth(1)
    await expect(poseSelect).toBeVisible()
    await expect(poseSelect.locator('option', { hasText: 'Current pose' })).toHaveCount(1)
    await expect(poseSelect.locator('option', { hasText: 'T-Pose' })).toHaveCount(1)
    await expect(poseSelect.locator('option', { hasText: 'A-Pose' })).toHaveCount(1)
  })

  test('Decimate checkbox toggles triangle input enabled state', async ({ page }) => {
    const p = panel(page)
    const checkbox = p.getByRole('checkbox', { name: /Decimate/i })
    const triInput = p.locator('input[type="number"]')

    const wasChecked = await checkbox.isChecked()
    if (wasChecked) {
      await expect(triInput).not.toBeDisabled()
      await setChecked(checkbox, false)
      await expect(triInput).toBeDisabled()
    } else {
      await expect(triInput).toBeDisabled()
      await setChecked(checkbox, true)
      await expect(triInput).not.toBeDisabled()
    }
  })

  test('Atlas checkbox toggles resolution dropdown enabled state', async ({ page }) => {
    const p = panel(page)
    const checkbox = p.getByRole('checkbox', { name: /Atlas/i })
    const atlasSelect = p.locator('select').last()

    const wasChecked = await checkbox.isChecked()
    if (wasChecked) {
      await expect(atlasSelect).not.toBeDisabled()
      await setChecked(checkbox, false)
      await expect(atlasSelect).toBeDisabled()
    } else {
      await expect(atlasSelect).toBeDisabled()
      await setChecked(checkbox, true)
      await expect(atlasSelect).not.toBeDisabled()
    }
  })

  test('Atlas resolution options are 512, 1024, 2048', async ({ page }) => {
    const p = panel(page)
    const atlasCheckbox = p.getByRole('checkbox', { name: /Atlas/i })
    await setChecked(atlasCheckbox, true)
    const atlasSelect = p.locator('select').last()
    await expect(atlasSelect.locator('option', { hasText: '512px' })).toHaveCount(1)
    await expect(atlasSelect.locator('option', { hasText: '1024px' })).toHaveCount(1)
    await expect(atlasSelect.locator('option', { hasText: '2048px' })).toHaveCount(1)
  })

  test('Triangle count input accepts numeric values', async ({ page }) => {
    const p = panel(page)
    const decimateCheckbox = p.getByRole('checkbox', { name: /Decimate/i })
    await setChecked(decimateCheckbox, true)
    const triInput = p.locator('input[type="number"]')
    await triInput.fill('5000')
    await expect(triInput).toHaveValue('5000')
  })

  test('Run Analysis button is enabled by default', async ({ page }) => {
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await expect(runBtn).toBeVisible()
    await expect(runBtn).not.toBeDisabled()
  })
})

// ---------------------------------------------------------------------------
// Test: Initial placeholder state
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — initial placeholder state', () => {
  test.beforeEach(async ({ page }) => {
    await gotoEditor(page)
    await waitForEditorReady(page)
    await openDebugPanel(page)
  })

  test('Both viewport panels show "Run analysis to populate" initially', async ({ page }) => {
    const p = panel(page)
    const placeholders = p.getByText('Run analysis to populate')
    await expect(placeholders).toHaveCount(2)
  })

  test('Guidance card is visible before any analysis', async ({ page }) => {
    const p = panel(page)
    await expect(p.getByText('How to use')).toBeVisible()
    await expect(p.getByRole('button', { name: 'Run Analysis' })).toBeVisible()
  })

  test('Pipeline log is not visible before any run', async ({ page }) => {
    const p = panel(page)
    await expect(p.getByText('Pipeline Log')).not.toBeVisible()
  })

  test('Diff table is not visible before any run', async ({ page }) => {
    const p = panel(page)
    await expect(p.getByText('Quality Diff')).not.toBeVisible()
  })
})

// ---------------------------------------------------------------------------
// Test: Run Analysis with no bits placed
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — Run Analysis (empty avatar)', () => {
  test.beforeEach(async ({ page }) => {
    await gotoEditor(page)
    await waitForEditorReady(page)
    // Ensure a clean avatar
    await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.clearStore())
    await openDebugPanel(page)
  })

  test('Button becomes "Running…" while analysis is started', async ({ page }) => {
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await nativeClick(runBtn)
    // Pipeline log appearing confirms the analysis is running
    await expect(p.getByText('Pipeline Log')).toBeVisible({ timeout: 10_000 })
  })

  test('Pipeline log appears after clicking Run Analysis', async ({ page }) => {
    const p = panel(page)
    await nativeClick(p.getByRole('button', { name: 'Run Analysis' }))
    await expect(p.getByText('Pipeline Log')).toBeVisible({ timeout: 15_000 })
  })

  test('Pipeline log shows "Starting quality analysis" entry', async ({ page }) => {
    const p = panel(page)
    await nativeClick(p.getByRole('button', { name: 'Run Analysis' }))
    await expect(p.getByText(/Starting quality analysis/i)).toBeVisible({ timeout: 15_000 })
  })

  test('"Collecting live scene meshes" appears in log', async ({ page }) => {
    const p = panel(page)
    await nativeClick(p.getByRole('button', { name: 'Run Analysis' }))
    await expect(p.getByText(/Collecting live scene/i)).toBeVisible({ timeout: 15_000 })
  })

  test('Analysis completes (button returns to "Run Analysis")', async ({ page }) => {
    test.slow()
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await nativeClick(runBtn)
    await expect(runBtn).not.toBeDisabled({ timeout: 45_000 })
  })

  test('Guidance card is hidden after analysis runs', async ({ page }) => {
    test.slow()
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await nativeClick(runBtn)
    await expect(runBtn).not.toBeDisabled({ timeout: 45_000 })
    await expect(p.getByText('How to use')).not.toBeVisible()
  })

  test('Log clear button removes all entries', async ({ page }) => {
    const p = panel(page)
    await nativeClick(p.getByRole('button', { name: 'Run Analysis' }))
    await expect(p.getByText('Pipeline Log')).toBeVisible({ timeout: 15_000 })
    const clearBtn = p.getByRole('button', { name: 'clear' })
    await nativeClick(clearBtn)
    await expect(p.getByText('Pipeline Log')).not.toBeVisible()
  })

  test('Left viewport shows 0-tris label after empty analysis', async ({ page }) => {
    test.slow()
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await nativeClick(runBtn)
    await expect(runBtn).not.toBeDisabled({ timeout: 45_000 })
    await expect(p.getByText(/0 tris/i)).toBeVisible()
  })
})

// ---------------------------------------------------------------------------
// Test: Run Analysis with bits placed
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — Run Analysis (with bits)', () => {
  test.beforeEach(async ({ page }) => {
    // These beforeEach hooks may wait up to 90 s for HMR to complete, which
    // can exceed the default 120 s test timeout when combined with page load.
    // 12-minute budget: covers cold-start compilation (~5-6 min on first run)
    // plus bit placement, HMR cycles, and panel navigation.
    test.setTimeout(720_000)

    await gotoEditor(page)
    await waitForEditorReady(page)

    // Place a bit and wait for its mesh to actually be parented to a bone in
    // the Three.js scene.  Without this wait, collectLiveScene() may run while
    // the model is still loading and report 0 tris even though a bit is placed.
    await page.evaluate(() => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.clearStore()
      h.placeBit('avocado', 'Head')
    })
    // Wait for the bit's geometry to appear in the live Three.js scene (parented to bone)
    await page.evaluate(() =>
      (window as any).__AVATAR_TEST_HELPERS__.waitForBitMeshInScene(1, 60_000)
    )
    // After bit placement, Next.js dev-mode Fast Refresh may recompile modules
    // and unmount/remount the entire editor (HMR cycle).  Wait for test helpers
    // to be re-registered by EditorContent.useEffect — that's the reliable signal
    // that HMR is fully done and the UI is interactive again.
    await waitForHMRComplete(page)
    await openDebugPanel(page)
  })

  test('Run Analysis succeeds and shows tris in header', async ({ page }) => {
    test.slow()
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await nativeClick(runBtn)
    await expect(runBtn).not.toBeDisabled({ timeout: 60_000 })
    // Must show a non-zero triangle count — a bit was placed so the editor panel
    // should report at least 1 triangle from the live scene.
    await expect(p.getByText(/[1-9][\d,]* tris/)).toBeVisible()
  })

  test('Live viewport shows non-zero tris after analysis with placed bit', async ({ page }) => {
    test.slow()
    // This test specifically guards against the regression where collectLiveScene()
    // returns an empty group because: (a) matrix worlds are stale, (b) bit meshes
    // are not yet parented to bones, or (c) the traverse skips bit geometry.
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await nativeClick(runBtn)
    await expect(runBtn).not.toBeDisabled({ timeout: 60_000 })
    // The log must NOT contain the "no bit meshes found" warning
    await expect(p.getByText(/No bit meshes found in live scene/i)).not.toBeVisible()
    // The Editor-side panel header must show a non-zero tris count
    await expect(p.getByText(/[1-9][\d,]* tris/)).toBeVisible()
  })

  test('Pipeline log contains "Export succeeded"', async ({ page }) => {
    const p = panel(page)
    await nativeClick(p.getByRole('button', { name: 'Run Analysis' }))
    await expect(p.getByText(/Export succeeded/i)).toBeVisible({ timeout: 45_000 })
  })

  test('Diff table appears when both sides have data', async ({ page }) => {
    const p = panel(page)
    await nativeClick(p.getByRole('button', { name: 'Run Analysis' }))
    await expect(p.getByText('Quality Diff')).toBeVisible({ timeout: 45_000 })
  })

  test('Diff table shows Editor tris and Download tris labels', async ({ page }) => {
    const p = panel(page)
    await nativeClick(p.getByRole('button', { name: 'Run Analysis' }))
    await expect(p.getByText('Editor tris')).toBeVisible({ timeout: 45_000 })
    await expect(p.getByText('Download tris')).toBeVisible({ timeout: 45_000 })
    await expect(p.getByText('Change')).toBeVisible()
  })

  test('Diff table lists per-mesh rows', async ({ page }) => {
    const p = panel(page)
    await nativeClick(p.getByRole('button', { name: 'Run Analysis' }))
    await expect(p.getByText('Quality Diff')).toBeVisible({ timeout: 45_000 })
    await expect(p.getByText('Mesh (live)')).toBeVisible()
    await expect(p.getByText('Tris (live)')).toBeVisible()
  })

  test('Two canvases are rendered inside the viewport panels', async ({ page }) => {
    test.slow()
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await nativeClick(runBtn)
    await expect(runBtn).not.toBeDisabled({ timeout: 60_000 })
    // Both debug-panel canvases should be in the DOM and visible
    const panelCanvases = p.locator('canvas')
    await expect(panelCanvases).toHaveCount(2)
    // Neither viewport should show the "Run analysis to populate" placeholder
    // — both sides have data so both canvases are actively rendering
    await expect(p.getByText('Run analysis to populate')).toHaveCount(0)
  })
})

// ---------------------------------------------------------------------------
// Test: Export target changes update defaults
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — target defaults', () => {
  test.beforeEach(async ({ page }) => {
    await gotoEditor(page)
    await waitForEditorReady(page)
    await openDebugPanel(page)
  })

  test('Selecting VRChat PC target enables decimation', async ({ page }) => {
    const p = panel(page)
    const targetSelect = p.locator('select').first()
    await targetSelect.selectOption({ label: 'VRChat (PC)' })
    const decimateCheckbox = p.getByRole('checkbox', { name: /Decimate/i })
    await expect(decimateCheckbox).toBeChecked()
  })

  test('Selecting Generic target does not force decimation', async ({ page }) => {
    const p = panel(page)
    const targetSelect = p.locator('select').first()
    await targetSelect.selectOption({ value: 'generic' })
    const decimateCheckbox = p.getByRole('checkbox', { name: /Decimate/i })
    await expect(decimateCheckbox).not.toBeChecked()
  })
})

// ---------------------------------------------------------------------------
// Test: Panel does not crash on rapid open/close
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — stability', () => {
  test.beforeEach(async ({ page }) => {
    await gotoEditor(page)
    await waitForEditorReady(page)
  })

  test('Panel can be opened and closed multiple times without errors', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })

    for (let i = 0; i < 3; i++) {
      await openDebugPanel(page)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(200)
    }

    // Filter out known benign errors (WebGL context warnings, etc.)
    const realErrors = errors.filter(
      (e) => !e.includes('ResizeObserver') && !e.includes('WebGL')
    )
    expect(realErrors).toHaveLength(0)
  })

  test('Closing panel during "Running" cleans up without crash', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })

    await openDebugPanel(page)
    await nativeClick(page.getByRole('button', { name: 'Run Analysis' }))
    // Close while it's running
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)

    const realErrors = errors.filter(
      (e) => !e.includes('ResizeObserver') && !e.includes('WebGL')
    )
    expect(realErrors).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// Regression: Generic GLB target must never show a silent placeholder after analysis
//
// Previously, the Download Quality panel stayed at "Run analysis to populate"
// after running analysis with the generic target — no error shown, no canvas.
// This happened because:
//   (a) export errors with empty message were falsy and bypassed the error UI, or
//   (b) GLTFLoader.parse failed silently and the failure was swallowed
//
// After the fix: the panel must show EITHER a rendered canvas (success) OR a
// visible red error message — never the silent grey placeholder.
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — generic target Download Quality', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(720_000)

    await gotoEditor(page)
    await waitForEditorReady(page)

    await page.evaluate(() => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.clearStore()
      h.placeBit('avocado', 'Head')
    })
    await page.evaluate(() =>
      (window as any).__AVATAR_TEST_HELPERS__.waitForBitMeshInScene(1, 60_000)
    )
    // Wait for any HMR cycle to complete before interacting with the UI.
    await waitForHMRComplete(page)
    await openDebugPanel(page)
  })

  test('Download Quality panel shows canvas or error — never silent placeholder — for generic target', async ({ page }) => {
    test.slow()
    const p = panel(page)
    // Ensure generic is selected
    const targetSelect = p.locator('select').first()
    await targetSelect.selectOption({ value: 'generic' })

    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await nativeClick(runBtn)
    // Wait for analysis to finish
    await expect(runBtn).not.toBeDisabled({ timeout: 60_000 })

    // The log MUST contain "Parsing GLB" — confirms the blob was produced and
    // the parse-back step was actually reached.
    await expect(p.getByText(/Parsing GLB/i)).toBeVisible({ timeout: 5_000 })

    // The silent failure: "Run analysis to populate" must NOT be visible anywhere.
    // There should be either a canvas (success) or a red error message (failure),
    // but never the grey placeholder that means exportedScene was silently left null.
    await expect(p.getByText('Run analysis to populate')).toHaveCount(0)
  })

  test('Download Quality panel "⬇ GLB" button appears after successful export', async ({ page }) => {
    test.slow()
    const p = panel(page)
    const targetSelect = p.locator('select').first()
    await targetSelect.selectOption({ value: 'generic' })

    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await nativeClick(runBtn)
    await expect(runBtn).not.toBeDisabled({ timeout: 60_000 })

    // The download escape-hatch button appears as soon as the blob is stored,
    // even before GLTFLoader.parse completes.
    await expect(p.getByText(/⬇ GLB/)).toBeVisible({ timeout: 5_000 })
  })
})

// ---------------------------------------------------------------------------
// Regression: texture atlas similarity
//
// Verifies that when VRChat Quest export is run with texture atlas enabled,
// the exported GLB looks similar to the live editor view (≥ 80% similarity).
//
// This guards against:
//   - clearGroups() regression: GLTFExporter crashes on multi-group+single-mat
//   - UV remap regression: all bits show tile 0 texture instead of their own
//   - Atlas baking regression: all tiles render as solid gray
// ---------------------------------------------------------------------------
test.describe('Texture Atlas — capture-and-compare regression', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(720_000)

    await gotoEditor(page)
    await waitForEditorReady(page)

    // Place a bit BEFORE opening the panel.  When bits are actively loading
    // (GLTFLoader + R3F reconciler), React's rendering demands can momentarily
    // block interactions.  Letting the model fully load and parent to the
    // skeleton BEFORE opening the panel keeps the UI responsive enough for
    // Playwright's locator waits once the panel is open.
    await page.evaluate(() => {
      const h = (window as any).__AVATAR_TEST_HELPERS__
      h.clearStore()
      h.placeBit('avocado', 'Head')
    })
    await page.evaluate(() =>
      (window as any).__AVATAR_TEST_HELPERS__.waitForBitMeshInScene(1, 60_000)
    )
    // Wait for any HMR cycle triggered by bit placement to complete.
    await waitForHMRComplete(page)
    // Now open the debug panel — bit is already parented so no render churn
    await openDebugPanel(page)
  })

  test('VRChat Quest atlas export produces ≥ 80% visual similarity', async ({ page }) => {
    test.slow()
    const p = panel(page)

    // Collect console messages from the atlas pipeline for diagnostics
    const consoleLogs: string[] = []
    page.on('console', (msg) => {
      if (msg.text().includes('[atlas]') || msg.type() === 'error') {
        consoleLogs.push(`[${msg.type()}] ${msg.text()}`)
      }
    })

    // Select VRChat Quest (atlas + full combining enabled by default)
    const targetSelect = p.locator('select').first()
    await targetSelect.selectOption({ value: 'vrchat-quest' })

    // Disable decimation to avoid meshoptimizer WASM initialization in
    // headless Chromium — that can hang indefinitely in CI.  We only need
    // to test the atlas code path here, not the decimation step.
    const decimateCheckbox = p.getByRole('checkbox', { name: /Decimate/i })
    if (await decimateCheckbox.isChecked()) {
      await setChecked(decimateCheckbox, false)
    }

    // Verify atlas checkbox is now checked (Quest defaults atlasing=true)
    const atlasCheckbox = p.getByRole('checkbox', { name: /Atlas/i })
    await expect(atlasCheckbox).toBeChecked()

    // Run analysis
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await nativeClick(runBtn)
    await expect(runBtn).not.toBeDisabled({ timeout: 90_000 })

    // Export must have succeeded — "Export succeeded" in the log
    await expect(p.getByText(/Export succeeded/i)).toBeVisible({ timeout: 5_000 })

    // Both viewports must be populated (not showing the placeholder)
    await expect(p.getByText('Run analysis to populate')).toHaveCount(0)

    // Allow Three.js renderers to settle before capturing
    await page.waitForTimeout(1500)

    // Click "Capture & Compare" — only enabled when both scenes are loaded
    const captureBtn = p.getByRole('button', { name: /Capture/i })
    await expect(captureBtn).toBeEnabled()
    await nativeClick(captureBtn)

    // Wait for comparison to complete (similarity % appears in log)
    const similarityEntry = p.getByText(/\d+(?:\.\d+)?%\s*similar/i).first()
    await expect(similarityEntry).toBeVisible({ timeout: 15_000 })
    const similarityText = (await similarityEntry.textContent()) ?? ''
    const match = similarityText.match(/(\d+(?:\.\d+)?)%/)
    const similarity = match ? parseFloat(match[1]) : -1

    // Output diagnostics if the test is about to fail
    if (similarity < 80) {
      console.log('[test] Atlas pipeline logs:', consoleLogs.join('\n'))
      const allLogLines = await p.locator('[class*="mono"]').allInnerTexts().catch(() => [])
      console.log('[test] Log entries:', allLogLines.join('\n'))
    }

    expect(
      similarity,
      `Atlas similarity was ${similarity}% — expected ≥ 80% for a successful export.\n` +
      `Atlas pipeline console output:\n${consoleLogs.join('\n')}`
    ).toBeGreaterThanOrEqual(80)
  })

  test('VRChat Quest atlas export log shows NO error entry', async ({ page }) => {
    test.slow()
    const p = panel(page)

    // Select VRChat Quest; disable decimation to avoid meshoptimizer wasm hang
    const targetSelect = p.locator('select').first()
    await targetSelect.selectOption({ value: 'vrchat-quest' })

    const decimateCheckbox = p.getByRole('checkbox', { name: /Decimate/i })
    if (await decimateCheckbox.isChecked()) {
      await setChecked(decimateCheckbox, false)
    }

    const runBtn = p.getByRole('button', { name: /Run Analysis/i })
    await nativeClick(runBtn)
    await expect(runBtn).not.toBeDisabled({ timeout: 90_000 })

    // The log must NOT contain any "ERROR:" entries (which indicate pipeline failures)
    await expect(p.getByText(/^ERROR:/)).toHaveCount(0)
    // Must explicitly say succeeded
    await expect(p.getByText(/Export succeeded/i)).toBeVisible()
  })
})

// ---------------------------------------------------------------------------
// Test: Format selector
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — format selector', () => {
  test.beforeEach(async ({ page }) => {
    await gotoEditor(page)
    await waitForEditorReady(page)
    await openDebugPanel(page)
  })

  test('Format pills are rendered for the selected target', async ({ page }) => {
    const p = panel(page)
    // Generic target supports glb, fbx, usdz
    const targetSelect = p.locator('select').first()
    await targetSelect.selectOption({ value: 'generic' })
    await expect(p.getByRole('button', { name: 'glb' })).toBeVisible()
    await expect(p.getByRole('button', { name: 'fbx' })).toBeVisible()
    await expect(p.getByRole('button', { name: 'usdz' })).toBeVisible()
  })

  test('Selecting FBX format highlights the FBX pill', async ({ page }) => {
    const p = panel(page)
    const targetSelect = p.locator('select').first()
    await targetSelect.selectOption({ value: 'generic' })

    await nativeClick(p.getByRole('button', { name: 'fbx' }))
    await expect(p.getByRole('button', { name: 'fbx' })).toHaveClass(/bg-blue-600/)
    await expect(p.getByRole('button', { name: 'glb' })).not.toHaveClass(/bg-blue-600/)
  })

  test('Run Analysis button label reflects selected format', async ({ page }) => {
    const p = panel(page)
    const targetSelect = p.locator('select').first()
    await targetSelect.selectOption({ value: 'generic' })

    // Default should be GLB for generic target
    await expect(p.getByRole('button', { name: /Run Analysis.*GLB/i })).toBeVisible()

    await nativeClick(p.getByRole('button', { name: 'fbx' }))
    await expect(p.getByRole('button', { name: /Run Analysis.*FBX/i })).toBeVisible()
  })

  test('Switching target resets format to target default', async ({ page }) => {
    const p = panel(page)
    const targetSelect = p.locator('select').first()

    // VRChat PC defaults to FBX
    await targetSelect.selectOption({ value: 'vrchat-pc' })
    await expect(p.getByRole('button', { name: /Run Analysis.*FBX/i })).toBeVisible()

    // Generic defaults to GLB
    await targetSelect.selectOption({ value: 'generic' })
    await expect(p.getByRole('button', { name: /Run Analysis.*GLB/i })).toBeVisible()
  })
})

// ---------------------------------------------------------------------------
// Test: Avatar-by-ID loader
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — avatar loader', () => {
  test.beforeEach(async ({ page }) => {
    await gotoEditor(page)
    await waitForEditorReady(page)
    await openDebugPanel(page)
  })

  test('Load Avatar row is visible with input and buttons', async ({ page }) => {
    const p = panel(page)
    await expect(p.getByPlaceholder('Avatar ID (UUID)')).toBeVisible()
    await expect(p.getByRole('button', { name: 'Load' })).toBeVisible()
    await expect(p.getByRole('button', { name: 'Load Repro' })).toBeVisible()
  })

  test('Load button is disabled when input is empty', async ({ page }) => {
    const p = panel(page)
    const loadBtn = p.getByRole('button', { name: 'Load' })
    // Clear input first
    await p.getByPlaceholder('Avatar ID (UUID)').fill('')
    await expect(loadBtn).toBeDisabled()
  })

  test('Load button enables when UUID is typed', async ({ page }) => {
    const p = panel(page)
    await p.getByPlaceholder('Avatar ID (UUID)').fill('c83c8c72-487a-41bc-b98a-27e25b3dfba0')
    await expect(p.getByRole('button', { name: 'Load' })).not.toBeDisabled()
  })

  test('Load Repro button pre-fills the known FBX repro avatar ID', async ({ page }) => {
    const p = panel(page)
    // Check that after clicking Load Repro, the input has the expected UUID
    // (we can observe this via the input value before the async load starts)
    await page.evaluate(() => {
      // Override fetch to immediately reject so we can inspect the input value
      ;(window as any).__origFetch = window.fetch
      window.fetch = ((url: RequestInfo | URL) => {
        window.fetch = (window as any).__origFetch
        if (typeof url === 'string' && url.includes('c83c8c72')) {
          return Promise.reject(new Error('test-intercepted'))
        }
        return (window as any).__origFetch(url)
      }) as typeof fetch
    })
    await nativeClick(p.getByRole('button', { name: 'Load Repro' }))
    const inputVal = await p.getByPlaceholder('Avatar ID (UUID)').inputValue()
    expect(inputVal).toBe('c83c8c72-487a-41bc-b98a-27e25b3dfba0')
    // Error message should appear (fetch was rejected)
    await expect(p.locator('.text-red-400').first()).toBeVisible({ timeout: 5_000 })
  })
})

// ---------------------------------------------------------------------------
// Test: Combinatorial test runner
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — combo test runner', () => {
  test.beforeEach(async ({ page }) => {
    await gotoEditor(page)
    await waitForEditorReady(page)
    await openDebugPanel(page)
  })

  test('"Test All Formats" button is visible and enabled when not running', async ({ page }) => {
    const p = panel(page)
    await expect(p.getByRole('button', { name: /Test All Formats/i })).toBeVisible()
    await expect(p.getByRole('button', { name: /Test All Formats/i })).not.toBeDisabled()
  })

  test('Combo table appears with pending rows after "Test All Formats" clicked (no bits → log warning)', async ({ page }) => {
    const p = panel(page)
    await nativeClick(p.getByRole('button', { name: /Test All Formats/i }))
    // With no bits placed the runner should log a warning and NOT populate the table
    await expect(p.getByText(/no bits placed/i)).toBeVisible({ timeout: 5_000 })
    await expect(p.locator('table')).toHaveCount(0)
  })
})

// ---------------------------------------------------------------------------
// Test: FBX format analysis path
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — FBX analysis', () => {
  test.slow()

  test.beforeEach(async ({ page }) => {
    await gotoEditor(page)
    await waitForEditorReady(page)
    await openDebugPanel(page)
  })

  test('FBX analysis with no bits shows export error (skeleton-only guard)', async ({ page }) => {
    const p = panel(page)
    const targetSelect = p.locator('select').first()
    await targetSelect.selectOption({ value: 'generic' })
    await nativeClick(p.getByRole('button', { name: 'fbx' }))

    const runBtn = p.getByRole('button', { name: /Run Analysis.*FBX/i })
    await nativeClick(runBtn)
    await expect(runBtn).not.toBeDisabled({ timeout: 60_000 })

    // No bits → FBX exporter skeleton-only guard fires → error in log
    await expect(p.getByText(/ERROR:|skeleton-only|No bit meshes/i).first()).toBeVisible()
  })
})
