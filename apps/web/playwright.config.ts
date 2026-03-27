import { defineConfig, devices } from '@playwright/test'
import dotenv from 'dotenv'
import path from 'path'

// Load .env.local so CLERK_SECRET_KEY is available to globalSetup and test processes
dotenv.config({ path: path.resolve(__dirname, '.env.local') })

export const STORAGE_STATE = path.resolve(__dirname, 'tests/.auth/user.json')

export default defineConfig({
  testDir: './tests',
  globalSetup: './tests/global-setup.ts',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['list'], ['html']],
  use: {
    baseURL: 'http://localhost:3000',
    headless: true,
    viewport: { width: 1280, height: 720 },
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure'
  },

  webServer: {
    // Build and start the Next.js app for CI. Reuse an existing server when
    // running locally to speed up developer iteration.
    command: 'npm run build && npm run start',
    cwd: process.cwd(),
    env: { PORT: '3000' },
    url: 'http://localhost:3000',
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
  },

  projects: [
    // Run auth setup once before the export-quality-debug tests
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      // export-quality-debug requires auth (storageState) — run it only via chromium-auth
      testIgnore: /export-quality-debug\.spec\.ts/,
    },
    // Authenticated project — loads saved session so individual tests skip sign-in
    {
      name: 'chromium-auth',
      use: {
        ...devices['Desktop Chrome'],
        storageState: STORAGE_STATE,
      },
      dependencies: ['setup'],
      testMatch: /export-quality-debug\.spec\.ts|bisect-nav-click\.spec\.ts/,
    },
  ],
})
