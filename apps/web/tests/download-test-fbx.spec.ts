/**
 * Download Test FBX
 *
 * Playwright helper that loads an avatar by Supabase ID (or a locally-saved
 * avatar JSON), triggers an FBX export, and saves the downloaded file to
 * test-results/test-export.fbx for manual inspection in Unity.
 *
 * Usage:
 *   npx playwright test tests/download-test-fbx.spec.ts --headed
 *
 * To load a specific avatar, set the AVATAR_ID env var:
 *   AVATAR_ID=<supabase-uuid> npx playwright test tests/download-test-fbx.spec.ts --headed
 *
 * The downloaded FBX will be saved to:
 *   RoboMill-app/test-results/test-export.fbx
 *
 * Auth: uses the stored auth state from tests/.auth/ (run auth.setup.ts first
 * if you haven't already: npx playwright test tests/auth.setup.ts)
 */

import { test, expect, type Download } from '@playwright/test'
import * as path from 'path'
import * as fs from 'fs'

const AVATAR_ID = process.env.AVATAR_ID ?? null
const OUT_DIR   = path.join(__dirname, '..', 'test-results')
const OUT_FILE  = path.join(OUT_DIR, 'test-export.fbx')

// Re-use the authenticated browser state so we get a logged-in session.
test.use({ storageState: path.join(__dirname, '.auth', 'user.json') })

test('export FBX and save to test-results/', async ({ page }) => {
  fs.mkdirSync(OUT_DIR, { recursive: true })

  // ---- 1. Open editor ----
  await page.goto('/editor')

  // Wait for in-page test helpers (allow 60s for cold start + auth)
  await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__, { timeout: 60_000 })

  // Wait for skeleton to finish loading before placing bits or loading avatars
  await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton(30_000))

  // ---- 2. Load avatar ----
  if (AVATAR_ID) {
    // Load from Supabase collection by UUID
    console.log(`Loading avatar from collection: ${AVATAR_ID}`)
    const loadResult = await page.evaluate(
      (id) => (window as any).__AVATAR_TEST_HELPERS__.loadAvatarAndHydrate(id),
      AVATAR_ID
    )
    console.log('Load result:', JSON.stringify(loadResult))
  } else {
    // Fallback: place a single yellow armor bit on the Spine2 bone so the
    // export has something to produce. This avoids needing a saved avatar.
    // Replace bitId with a real bit ID from your catalog if needed.
    console.log('No AVATAR_ID set — placing test bit on Spine2')
    await page.evaluate(() =>
      (window as any).__AVATAR_TEST_HELPERS__.placeBit('yellow_armor_chest', 'Spine2')
    )
    // Wait for the bit mesh to appear in the scene
    await page.evaluate(() =>
      (window as any).__AVATAR_TEST_HELPERS__.waitForBitMeshInScene(1, 15_000)
    ).catch(() => console.warn('waitForBitMeshInScene timed out — proceeding anyway'))
  }

  // ---- 3. Open export modal ----
  // Click the export button (the download icon in the toolbar)
  const exportBtn = page.locator('[data-testid="export-button"], button:has-text("Export"), button[aria-label*="export" i], button[aria-label*="download" i]').first()
  await exportBtn.evaluate(el => (el as HTMLElement).click())

  // Wait for the export modal to appear
  await page.waitForSelector('[role="dialog"], .export-modal, [data-testid="export-modal"]', { timeout: 10_000 })
    .catch(() => console.warn('Export modal selector not found — trying fallback'))

  // ---- 4. Ensure FBX format is selected ----
  // The modal has a format selector; select FBX if not already set
  const fbxOption = page.locator('button:has-text("FBX"), [data-format="fbx"], select option[value="fbx"]').first()
  if (await fbxOption.count() > 0) {
    await fbxOption.evaluate(el => (el as HTMLElement).click())
  }

  // ---- 5. Trigger the FBX download and capture the file ----
  const [download]: [Download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    // Click the Download button inside the modal
    page.locator('button:has-text("Download"), button:has-text("Export FBX"), button[data-testid="download-btn"]')
      .first()
      .evaluate(el => (el as HTMLElement).click()),
  ])

  const suggestedName = download.suggestedFilename()
  console.log(`Downloaded: ${suggestedName}`)

  // Save to test-results/
  await download.saveAs(OUT_FILE)
  console.log(`Saved FBX to: ${OUT_FILE}`)

  // Basic sanity: file must be > 1 KB (FBX binary magic + header alone is ~80 bytes)
  const stat = fs.statSync(OUT_FILE)
  console.log(`File size: ${(stat.size / 1024).toFixed(1)} KB`)
  expect(stat.size).toBeGreaterThan(1024)

  // Verify FBX binary magic bytes: "Kaydara FBX Binary  \0"
  const fd = fs.openSync(OUT_FILE, 'r')
  const magic = Buffer.alloc(21)
  fs.readSync(fd, magic, 0, 21, 0)
  fs.closeSync(fd)
  expect(magic.toString('ascii', 0, 20)).toBe('Kaydara FBX Binary  ')
  console.log('FBX magic bytes: OK')
  console.log(`\nReady to import into Unity:\n  ${OUT_FILE}\n`)
})
