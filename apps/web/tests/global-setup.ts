/**
 * Playwright global setup — initialises Clerk test tokens before the test
 * suite runs so authenticated tests can sign in without a browser UI flow.
 *
 * Requires CLERK_SECRET_KEY to be present (loaded from .env.local via
 * dotenv in playwright.config.ts).
 */
import { clerkSetup } from '@clerk/testing/playwright'

export default async function globalSetup() {
  await clerkSetup()
}
