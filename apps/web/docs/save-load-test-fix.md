# Avatar Save/Load Test Fix Summary

## Problem
The comprehensive avatar save/load tests were failing with `Cannot read properties of null (reading 'position')` errors. The tests were unable to find bits after loading avatars from JSON.

## Root Cause
The issue had two parts:

### 1. **Skeleton Not Initialized During Load**
When `loadAvatarFromJSON()` was called in tests, the skeleton hadn't finished initializing yet. The `hydrateStore()` function validates each bit's `jointId` by calling `getBone(bit.jointId)`, which returns `null` if the skeleton isn't initialized. This caused all bits to be filtered out as "invalid joints" during the hydration process.

**Error path:**
```
Test calls loadAvatarFromJSON() 
  → hydrateStore() runs
    → getBone('Head') returns null (skeleton not ready)
      → Bit skipped with warning "Joint 'Head' not found in skeleton"
        → Store ends up empty after load
```

### 2. **Invalid Bit IDs in Tests**
The test was trying to use `'block_cube_01'` which doesn't exist in the bit catalog. Only existing bits like `'sunglasses'`, `'damaged-helmet'`, `'water-bottle'` etc. are available.

## Solution

### 1. Added Skeleton Wait Helper
Created a `waitForSkeleton()` helper function in the test helpers that polls until the skeleton is initialized:

**File:** `components/editor/EditorContent.tsx`
```typescript
waitForSkeleton: (timeout: number = 10000) => {
  const startTime = Date.now()
  return new Promise((resolve, reject) => {
    const checkInterval = setInterval(() => {
      if (hasBone('Head')) {
        clearInterval(checkInterval)
        resolve(true)
      } else if (Date.now() - startTime > timeout) {
        clearInterval(checkInterval)
        reject(new Error('Timeout waiting for skeleton to initialize'))
      }
    }, 100)
  })
},
```

### 2. Updated All Tests to Wait for Skeleton
Added skeleton initialization wait to all 4 comprehensive tests:

**File:** `tests/avatar-save-load-comprehensive.spec.ts`
```typescript
test('...', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => !!(window as any).__AVATAR_TEST_HELPERS__)
  await page.evaluate(() => (window as any).__AVATAR_TEST_HELPERS__.waitForSkeleton()) // ← Added this
  
  // Now safe to place and load bits...
})
```

### 3. Fixed Bit IDs
Changed test from invalid `'block_cube_01'` to valid catalog bits:
```typescript
// Before:
h.placeBit('block_cube_01', 'LeftHand')

// After:
h.placeBit('damaged-helmet', 'LeftHand')
```

## Test Results

All 4 comprehensive tests now pass consistently:

✅ **single bit: place, transform, save, load - preserves transforms**  
✅ **multiple bits: place several, transform, save, load - all preserve transforms**  
✅ **modify loaded avatar: load, modify, save, load - preserves new transforms**  
✅ **multiple save/load cycles: transforms remain stable**

Verified with 3 consecutive runs:
```
Run 1: 4 passed (5.8s)
Run 2: 4 passed (4.7s)
Run 3: 4 passed (6.0s)
```

## Related Files Changed

1. `components/editor/EditorContent.tsx` - Added `waitForSkeleton()` helper
2. `tests/avatar-save-load-comprehensive.spec.ts` - Added skeleton wait calls and fixed bit IDs
3. `lib/avatarSerializer.ts` - No changes needed (validation was working correctly)
4. `lib/avatarStore.ts` - No changes needed (isDirty flag system working as expected)

## Key Takeaway

**Timing is critical when loading avatars in tests.** The skeleton must be fully initialized before calling `loadAvatarFromJSON()`, otherwise the `hydrateStore()` validation will filter out all bits as invalid. The `waitForSkeleton()` helper ensures proper initialization order.
