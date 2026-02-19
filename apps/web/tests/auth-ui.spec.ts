/**
 * Auth UI Tests
 *
 * Verifies that sign-in / sign-up buttons are visible and functional in the
 * Navbar when the user is not authenticated. Runs against the local dev server
 * (or a Vercel preview) and does NOT require real Clerk credentials — it only
 * checks that the UI elements are rendered correctly and that clicking them
 * opens the Clerk modal (or at least doesn't throw).
 *
 * These tests catch the regression where ClerkProvider silently failed to
 * receive its publishable key on Vercel, making all auth UI invisible.
 */

import { test, expect } from '@playwright/test'

test.describe('Auth UI — signed-out state', () => {
  test.beforeEach(async ({ page }) => {
    // Clear any existing Clerk session cookies so we start unauthenticated
    await page.context().clearCookies()
    await page.goto('/')
    // Wait for navbar to be usable
    await page.waitForSelector('[data-testid="navbar-sign-in"], button:has-text("Sign In")', {
      timeout: 15_000,
    })
  })

  // ── Visibility ────────────────────────────────────────────────────────────

  test('Sign In button is visible in the navbar', async ({ page }) => {
    const signIn = page.getByTestId('navbar-sign-in')
    await expect(signIn).toBeVisible()
    await expect(signIn).toHaveText('Sign In')
  })

  test('Sign Up button is visible in the navbar', async ({ page }) => {
    const signUp = page.getByTestId('navbar-sign-up')
    await expect(signUp).toBeVisible()
    await expect(signUp).toHaveText('Sign Up')
  })

  test('auth buttons are rendered inside the navbar pill', async ({ page }) => {
    // The nav element that contains the glass-pill navbar should contain both buttons
    const nav = page.locator('nav')
    await expect(nav).toContainText('Sign In')
    await expect(nav).toContainText('Sign Up')
  })

  // ── Visual styling ────────────────────────────────────────────────────────

  test('Sign Up button has a blue background (prominent styling)', async ({ page }) => {
    const signUp = page.getByTestId('navbar-sign-up')
    // The button should have a blue background class applied
    const bgClass = await signUp.evaluate((el) =>
      el.className.includes('bg-blue')
    )
    expect(bgClass).toBe(true)
  })

  test('Sign In button has blue text color', async ({ page }) => {
    const signIn = page.getByTestId('navbar-sign-in')
    const textBlue = await signIn.evaluate((el) =>
      el.className.includes('text-blue')
    )
    expect(textBlue).toBe(true)
  })

  // ── UserButton is hidden when signed out ──────────────────────────────────

  test('Clerk UserButton avatar is NOT visible when signed out', async ({ page }) => {
    // Clerk's UserButton renders a button with "Open user button" aria-label
    const userButton = page.locator('[aria-label="Open user button"]')
    await expect(userButton).toBeHidden()
  })

  // ── Clicking opens Clerk modal ────────────────────────────────────────────

  test('clicking Sign In opens the Clerk modal or redirects to sign-in', async ({ page }) => {
    const signIn = page.getByTestId('navbar-sign-in')

    // Listen for any navigation or new dialog/iframe that Clerk mounts
    const [response] = await Promise.all([
      // Either a new request to Clerk's accounts domain, or a modal appearing
      page.waitForEvent('requestfinished', {
        predicate: (req) =>
          req.url().includes('clerk') ||
          req.url().includes('accounts.') ||
          req.url().includes('sign-in'),
        timeout: 10_000,
      }).catch(() => null), // tolerate timeout — modal may already be DOM-only
      signIn.click(),
    ])

    // At minimum, no JS errors should occur after clicking
    // Check that either Clerk modal iframe appeared OR a network request fired
    const clerkModal = page.locator('iframe[data-clerk-modal]')
    const isVisible = await clerkModal.isVisible().catch(() => false)

    if (!response && !isVisible) {
      // Fallback: check that a Clerk-related element appeared somewhere on page
      const anyClerkElement = page.locator('[class*="cl-"], [data-clerk], #clerk-components')
      const clerkPresent = await anyClerkElement.count()
      // If Clerk is not configured (no key) this will be 0, which is the regression to catch
      expect(clerkPresent).toBeGreaterThan(0)
    } else {
      // Either the network request or the iframe was found — Clerk is working
      expect(true).toBe(true)
    }
  })
})

test.describe('Auth UI — ClerkProvider bootstrap check', () => {
  test('page loads without Clerk initialization errors in console', async ({ page }) => {
    const clerkErrors: string[] = []

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text()
        // Clerk logs specific errors when publishable key is missing:
        if (
          text.includes('publishableKey') ||
          text.includes('clerk') ||
          text.includes('Clerk')
        ) {
          clerkErrors.push(text)
        }
      }
    })

    await page.context().clearCookies()
    await page.goto('/')
    // Give Clerk time to initialise
    await page.waitForTimeout(3_000)

    expect(clerkErrors).toHaveLength(0)
  })

  test('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is available at runtime', async ({ page }) => {
    await page.context().clearCookies()
    await page.goto('/')

    // If Clerk's publishable key was not forwarded the __clerk_frontend_api
    // or Clerk's own window object will be absent / have an empty key
    const clerkKey = await page.evaluate(() => {
      // Clerk sets window.Clerk once initialized; its config contains the frontend API
      const w = window as any
      return (
        w.__clerk_publishable_key ||
        w.Clerk?.publishableKey ||
        document.querySelector('script[data-clerk-publishable-key]')?.getAttribute('data-clerk-publishable-key') ||
        null
      )
    })

    // Key should exist and start with "pk_" (Clerk's prefix)
    expect(clerkKey).toBeTruthy()
    expect(String(clerkKey)).toMatch(/^pk_/)
  })
})
