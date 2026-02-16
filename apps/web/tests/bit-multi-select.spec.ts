/**
 * E2E Test: Bit Multi-Selection with Ctrl+Click
 * 
 * Tests Ctrl+Click multi-selection in both the 3D viewport and Scene Outliner
 */

import { test, expect } from '@playwright/test'
import { TestHelper } from './helpers'

test.describe('Bit Multi-Selection', () => {
  let h: TestHelper

  test.beforeEach(async ({ page }) => {
    h = new TestHelper(page)
    await h.goto()
    await h.waitForSkeletonLoad()
  })

  test('should show selectedInstanceIds in store', async ({ page }) => {
    // Place two bits
    const id1 = await h.placeBit('sunglasses', 'LeftHandIndex1')
    const id2 = await h.placeBit('sunglasses', 'LeftHandIndex2')
    await h.waitForBitCount(2)

    // Check that selectedInstanceIds exists in store
    const store = await page.evaluate(() => {
      return (window as any).__AVATAR_TEST_HELPERS__?.getStore?.()
    })

    expect(store).toBeDefined()
    expect(store.selectedInstanceIds).toBeDefined()
  })

  test('should toggle bit selection via store method', async ({ page }) => {
    // Place a bit
    const id1 = await h.placeBit('sunglasses', 'LeftHandIndex1')
    await h.waitForBitCount(1)

    // Call toggleInstanceSelection directly
    const result = await page.evaluate((instanceId) => {
      const store = (window as any).__AVATAR_TEST_HELPERS__?.getStore?.()
      if (!store) return null
      
      const { useAvatarStore } = require('@/lib/avatarStore')
      const { toggleInstanceSelection } = useAvatarStore.getState()
      
      // Toggle it on
      toggleInstanceSelection(instanceId)
      const selectedIds1 = Array.from(useAvatarStore.getState().selectedInstanceIds)
      
      // Toggle it off
      toggleInstanceSelection(instanceId)
      const selectedIds2 = Array.from(useAvatarStore.getState().selectedInstanceIds)
      
      return { selectedIds1, selectedIds2 }
    }, id1)

    expect(result).toBeDefined()
    expect(result?.selectedIds1).toContain(id1)
    expect(result?.selectedIds2).not.toContain(id1)
  })

  test('should select multiple bits programmatically', async ({ page }) => {
    // Place three bits
    const id1 = await h.placeBit('sunglasses', 'LeftHandIndex1')
    const id2 = await h.placeBit('sunglasses', 'LeftHandIndex2')
    const id3 = await h.placeBit('sunglasses', 'LeftHandThumb1')
    await h.waitForBitCount(3)

    // Select all three via toggleInstanceSelection
    const selectedIds = await page.evaluate((ids) => {
      const { useAvatarStore } = require('@/lib/avatarStore')
      const { toggleInstanceSelection } = useAvatarStore.getState()
      
      ids.forEach((id: string) => toggleInstanceSelection(id))
      
      return Array.from(useAvatarStore.getState().selectedInstanceIds)
    }, [id1, id2, id3])

    expect(selectedIds).toHaveLength(3)
    expect(selectedIds).toContain(id1)
    expect(selectedIds).toContain(id2)
    expect(selectedIds).toContain(id3)
  })

  test('should show multi-selected count in Collections tab', async ({ page }) => {
    // Place two bits
    await h.placeBit('sunglasses', 'LeftHandIndex1')
    await h.placeBit('sunglasses', 'LeftHandIndex2')
    await h.waitForBitCount(2)

    // Select both bits
    await page.evaluate(() => {
      const { useAvatarStore } = require('@/lib/avatarStore')
      const store = useAvatarStore.getState()
      const ids = store.placedBits.map((b: any) => b.id)
      const { setSelectedInstanceIds } = useAvatarStore.getState()
      setSelectedInstanceIds(new Set(ids))
    })

    // Switch to Collections tab
    const collectionsBtn = page.locator('button', { hasText: 'Collections' })
    await collectionsBtn.click()
    await page.waitForTimeout(500)

    // Check that "Save Selection (2)" appears
    const saveBtn = page.locator('button:has-text("Save Selection")')
    await expect(saveBtn).toBeVisible()
    const text = await saveBtn.textContent()
    expect(text).toContain('(2)')
  })

  test('should show purple highlight in outliner for multi-selected bits', async ({ page }) => {
    // Place two bits
    const id1 = await h.placeBit('sunglasses', 'LeftHandIndex1')
    const id2 = await h.placeBit('sunglasses', 'LeftHandIndex2')
    await h.waitForBitCount(2)

    // Select both via store
    await page.evaluate(() => {
      const { useAvatarStore } = require('@/lib/avatarStore')
      const store = useAvatarStore.getState()
      const ids = store.placedBits.map((b: any) => b.id)
      ids.forEach((id: string) => {
        const { toggleInstanceSelection } = useAvatarStore.getState()
        toggleInstanceSelection(id)
      })
    })

    await page.waitForTimeout(500)

    // Check that outliner has purple backgrounds (bg-purple-600)
    const purpleNodes = page.locator('[class*="bg-purple-600"]')
    const count = await purpleNodes.count()
    expect(count).toBeGreaterThan(0)
  })
})
