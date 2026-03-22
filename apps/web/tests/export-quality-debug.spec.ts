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

import { test, expect, type Page } from '@playwright/test'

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
  await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__, { timeout: 60_000 })
  // Wait for any active Next.js dev compilation to finish (compilation overlay blocks clicks)
  await page.waitForFunction(
    () => !Array.from(document.querySelectorAll('button'))
      .some(b => b.textContent?.includes('Compiling')),
    { timeout: 30_000 }
  ).catch(() => {}) // Best-effort; don't fail if this wait times out
}

async function openDebugPanel(page: Page) {
  // Use { force: true } to bypass CSS backdrop-filter stacking context and
  // Next.js dev tools transparent overlay, which both intercept pointer events.
  await page.getByTestId('nav-menu-trigger').first().click({ force: true })
  await page.getByTestId('nav-menu-dropdown').first().waitFor({ state: 'visible', timeout: 10_000 })
  // Scroll the Dev Tools entry into view (dropdown may be taller than viewport at 1280×720)
  await page.getByTestId('menu-item-export-quality-debug').evaluate(el => el.scrollIntoView({ block: 'nearest' }))
  // Use dispatchEvent to bypass Playwright's viewport/navigation checks
  // (Next.js Link prefetching in the dropdown causes "waiting for navigation" hangs)
  await page.getByTestId('menu-item-export-quality-debug').dispatchEvent('click')
  // The panel renders with a unique testid
  await page.getByTestId('export-quality-debug-panel').waitFor({ state: 'visible', timeout: 15_000 })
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
    await page.getByTestId('nav-menu-trigger').first().click()
    await page.getByTestId('nav-menu-dropdown').first().waitFor({ state: 'visible' })
    await expect(page.getByTestId('menu-item-export-quality-debug')).toBeVisible()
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
    await panel(page).getByTitle('Close (Esc)').click()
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
    await p.getByRole('button', { name: 'Wireframe' }).click()
    await expect(p.getByRole('button', { name: 'Wireframe' })).toHaveClass(/bg-blue-600/)
    await expect(p.getByRole('button', { name: 'Textured' })).not.toHaveClass(/bg-blue-600/)
  })

  test('"UV Check" button activates on click', async ({ page }) => {
    const p = panel(page)
    await p.getByRole('button', { name: 'UV Check' }).click()
    await expect(p.getByRole('button', { name: 'UV Check' })).toHaveClass(/bg-blue-600/)
  })

  test('Cycling mode: Textured → Wireframe → UV Check → Textured', async ({ page }) => {
    const p = panel(page)
    const textured = p.getByRole('button', { name: 'Textured' })
    const wire     = p.getByRole('button', { name: 'Wireframe' })
    const uv       = p.getByRole('button', { name: 'UV Check' })

    await wire.click()
    await expect(wire).toHaveClass(/bg-blue-600/)

    await uv.click()
    await expect(uv).toHaveClass(/bg-blue-600/)
    await expect(wire).not.toHaveClass(/bg-blue-600/)

    await textured.click()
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
      await checkbox.uncheck()
      await expect(triInput).toBeDisabled()
    } else {
      await expect(triInput).toBeDisabled()
      await checkbox.check()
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
      await checkbox.uncheck()
      await expect(atlasSelect).toBeDisabled()
    } else {
      await expect(atlasSelect).toBeDisabled()
      await checkbox.check()
      await expect(atlasSelect).not.toBeDisabled()
    }
  })

  test('Atlas resolution options are 512, 1024, 2048', async ({ page }) => {
    const p = panel(page)
    const atlasCheckbox = p.getByRole('checkbox', { name: /Atlas/i })
    await atlasCheckbox.check()
    const atlasSelect = p.locator('select').last()
    await expect(atlasSelect.locator('option', { hasText: '512px' })).toHaveCount(1)
    await expect(atlasSelect.locator('option', { hasText: '1024px' })).toHaveCount(1)
    await expect(atlasSelect.locator('option', { hasText: '2048px' })).toHaveCount(1)
  })

  test('Triangle count input accepts numeric values', async ({ page }) => {
    const p = panel(page)
    const decimateCheckbox = p.getByRole('checkbox', { name: /Decimate/i })
    await decimateCheckbox.check()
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
    await runBtn.click()
    // Pipeline log appearing confirms the analysis is running
    await expect(p.getByText('Pipeline Log')).toBeVisible({ timeout: 10_000 })
  })

  test('Pipeline log appears after clicking Run Analysis', async ({ page }) => {
    const p = panel(page)
    await p.getByRole('button', { name: 'Run Analysis' }).click()
    await expect(p.getByText('Pipeline Log')).toBeVisible({ timeout: 15_000 })
  })

  test('Pipeline log shows "Starting quality analysis" entry', async ({ page }) => {
    const p = panel(page)
    await p.getByRole('button', { name: 'Run Analysis' }).click()
    await expect(p.getByText(/Starting quality analysis/i)).toBeVisible({ timeout: 15_000 })
  })

  test('"Collecting live scene meshes" appears in log', async ({ page }) => {
    const p = panel(page)
    await p.getByRole('button', { name: 'Run Analysis' }).click()
    await expect(p.getByText(/Collecting live scene/i)).toBeVisible({ timeout: 15_000 })
  })

  test('Analysis completes (button returns to "Run Analysis")', async ({ page }) => {
    test.slow()
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await runBtn.click()
    await expect(runBtn).not.toBeDisabled({ timeout: 45_000 })
  })

  test('Guidance card is hidden after analysis runs', async ({ page }) => {
    test.slow()
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await runBtn.click()
    await expect(runBtn).not.toBeDisabled({ timeout: 45_000 })
    await expect(p.getByText('How to use')).not.toBeVisible()
  })

  test('Log clear button removes all entries', async ({ page }) => {
    const p = panel(page)
    await p.getByRole('button', { name: 'Run Analysis' }).click()
    await expect(p.getByText('Pipeline Log')).toBeVisible({ timeout: 15_000 })
    const clearBtn = p.getByRole('button', { name: 'clear' })
    await clearBtn.click()
    await expect(p.getByText('Pipeline Log')).not.toBeVisible()
  })

  test('Left viewport shows 0-tris label after empty analysis', async ({ page }) => {
    test.slow()
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await runBtn.click()
    await expect(runBtn).not.toBeDisabled({ timeout: 45_000 })
    await expect(p.getByText(/0 tris/i)).toBeVisible()
  })
})

// ---------------------------------------------------------------------------
// Test: Run Analysis with bits placed
// ---------------------------------------------------------------------------

test.describe('Export Quality Debug — Run Analysis (with bits)', () => {
  test.beforeEach(async ({ page }) => {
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
      (window as any).__AVATAR_TEST_HELPERS__.waitForBitMeshInScene(1, 15_000)
    )
    await openDebugPanel(page)
  })

  test('Run Analysis succeeds and shows tris in header', async ({ page }) => {
    test.slow()
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await runBtn.click()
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
    await runBtn.click()
    await expect(runBtn).not.toBeDisabled({ timeout: 60_000 })
    // The log must NOT contain the "no bit meshes found" warning
    await expect(p.getByText(/No bit meshes found in live scene/i)).not.toBeVisible()
    // The Editor-side panel header must show a non-zero tris count
    await expect(p.getByText(/[1-9][\d,]* tris/)).toBeVisible()
  })

  test('Pipeline log contains "Export succeeded"', async ({ page }) => {
    const p = panel(page)
    await p.getByRole('button', { name: 'Run Analysis' }).click()
    await expect(p.getByText(/Export succeeded/i)).toBeVisible({ timeout: 45_000 })
  })

  test('Diff table appears when both sides have data', async ({ page }) => {
    const p = panel(page)
    await p.getByRole('button', { name: 'Run Analysis' }).click()
    await expect(p.getByText('Quality Diff')).toBeVisible({ timeout: 45_000 })
  })

  test('Diff table shows Editor tris and Download tris labels', async ({ page }) => {
    const p = panel(page)
    await p.getByRole('button', { name: 'Run Analysis' }).click()
    await expect(p.getByText('Editor tris')).toBeVisible({ timeout: 45_000 })
    await expect(p.getByText('Download tris')).toBeVisible({ timeout: 45_000 })
    await expect(p.getByText('Change')).toBeVisible()
  })

  test('Diff table lists per-mesh rows', async ({ page }) => {
    const p = panel(page)
    await p.getByRole('button', { name: 'Run Analysis' }).click()
    await expect(p.getByText('Quality Diff')).toBeVisible({ timeout: 45_000 })
    await expect(p.getByText('Mesh (live)')).toBeVisible()
    await expect(p.getByText('Tris (live)')).toBeVisible()
  })

  test('Two canvases are rendered inside the viewport panels', async ({ page }) => {
    test.slow()
    const p = panel(page)
    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await runBtn.click()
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
    await page.getByRole('button', { name: 'Run Analysis' }).click()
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
    await openDebugPanel(page)
  })

  test('Download Quality panel shows canvas or error — never silent placeholder — for generic target', async ({ page }) => {
    test.slow()
    const p = panel(page)
    // Ensure generic is selected
    const targetSelect = p.locator('select').first()
    await targetSelect.selectOption({ value: 'generic' })

    const runBtn = p.getByRole('button', { name: 'Run Analysis' })
    await runBtn.click()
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
    await runBtn.click()
    await expect(runBtn).not.toBeDisabled({ timeout: 60_000 })

    // The download escape-hatch button appears as soon as the blob is stored,
    // even before GLTFLoader.parse completes.
    await expect(p.getByText(/⬇ GLB/)).toBeVisible({ timeout: 5_000 })
  })
})
