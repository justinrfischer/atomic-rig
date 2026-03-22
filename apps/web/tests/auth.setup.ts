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
  // Navigate to a public page so window.Clerk is available
  await page.goto('/')
  // Sign in via ticket strategy (no password — Clerk backend generates token)
  await clerk.signIn({
    page,
    emailAddress: process.env.TEST_USER_EMAIL ?? 'hunkevinlee@gmail.com',
  })
  // Verify navigation to the editor works
  await page.goto('/editor')
  // Save the authenticated session to disk
  await page.context().storageState({ path: STORAGE_STATE })
})
