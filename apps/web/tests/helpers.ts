import type { Page } from '@playwright/test'

export class TestHelper {
  page: Page
  constructor(page: Page) {
    this.page = page
  }

  async goto(url: string = '/') {
    await this.page.goto(url)
    // Wait for the in-page test helpers to be registered
    await this.page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__, { timeout: 10000 })
  }

  async waitForSkeletonLoad(timeout: number = 10000) {
    // Wait for the app's helper to be available, then call its waitForSkeleton
    await this.page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__, { timeout })
    await this.page.evaluate((t: number) => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton(t), timeout)
  }

  async placeBit(bitId: string, jointId: string) {
    // Calls the in-app helper to place a bit and returns the selected instance id
    const id = await this.page.evaluate(({ b, j }) => {
      return (window as any).__AVATAR_TEST_HELPERS__.placeBit(b, j)
    }, { b: bitId, j: jointId })
    return id
  }

  // Convenience wrappers for common helper functions
  async waitForBitCount(expectedCount: number, timeout: number = 5000) {
    return await this.page.evaluate(({ c, t }) => (window as any).__AVATAR_TEST_HELPERS__.waitForBitCount(c, t), { c: expectedCount, t: timeout })
  }

  async getStore() {
    return await this.page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.getStore())
  }
}
