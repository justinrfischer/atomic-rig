# Avatar Loading Fix - Real World Usage

## Problem
Avatar bits were not loading when:
1. Clicking "Open Editor" from the My Avatars page
2. Using Quick Load (Ctrl+B) to load a saved avatar
3. Importing avatars via drag & drop

The comprehensive tests passed, but real-world usage failed because the UI code paths didn't wait for the skeleton to initialize before calling `hydrateStore()`.

## Root Cause

**Skeleton Initialization Timing Issue**

The `hydrateStore()` function validates each bit by checking if its `jointId` exists in the skeleton:
```typescript
const joint = getBone(bit.jointId)
if (!joint) {
  // Bit is skipped - joint not found!
  invalidJoints.push(bit.jointId)
  continue
}
```

If the skeleton isn't initialized yet, `getBone()` returns `null`, causing ALL bits to be filtered out as "invalid joints".

The tests passed because they explicitly waited for the skeleton using `waitForSkeleton()`. But the UI code didn't have this wait, causing the race condition.

## Solution

### 1. Created Async Version of hydrateStore

**File:** `lib/avatarSerializer.ts`

Added `hydrateStoreAsync()` that waits for skeleton before hydrating:

```typescript
async function waitForSkeleton(timeout: number = 10000): Promise<void> {
  return new Promise((resolve, reject) => {
    const checkInterval = setInterval(() => {
      const bone = getBone('Head')
      if (bone) {
        clearInterval(checkInterval)
        resolve()
      } else if (Date.now() - startTime > timeout) {
        clearInterval(checkInterval)
        reject(new Error('Timeout waiting for skeleton'))
      }
    }, 100)
  })
}

export async function hydrateStoreAsync(avatar: Avatar): Promise<...> {
  await waitForSkeleton()  // ← Wait for skeleton first!
  return hydrateStore(avatar)
}
```

### 2. Updated All UI Load Paths

#### A. URL Parameter Loading
**File:** `components/editor/EditorContent.tsx`

Added `useEffect` to handle `?avatarId=...` URL parameter:
```typescript
useEffect(() => {
  const avatarId = searchParams.get('avatarId')
  if (avatarId) {
    ;(async () => {
      const avatar = loadAvatarFromCollection(avatarId)
      if (avatar) {
        await hydrateStoreAsync(avatar)  // ← Uses async version
      }
    })()
  }
}, [searchParams])
```

#### B. Quick Load Sidebar
**File:** `components/editor/AvatarSidebar.tsx`

Changed from sync to async hydrate:
```typescript
// Before:
hydrateStore(avatar)

// After:
await hydrateStoreAsync(avatar)
```

#### C. Import/Drop Functionality
**Files:** `components/editor/Navbar.tsx`, `components/editor/EditorContent.tsx`

Changed from sync to async:
```typescript
// Before:
const result = hydrateStore(avatar)

// After:
const result = await hydrateStoreAsync(avatar)
```

## Files Changed

1. **lib/avatarSerializer.ts**
   - Added `waitForSkeleton()` helper function
   - Added `hydrateStoreAsync()` export

2. **components/editor/EditorContent.tsx**
   - Added `useEffect` for `avatarId` URL parameter
   - Changed drag & drop import to use `hydrateStoreAsync`

3. **components/editor/AvatarSidebar.tsx**
   - Changed quick load to use `hydrateStoreAsync`

4. **components/editor/Navbar.tsx**
   - Changed import functionality to use `hydrateStoreAsync`

## Testing

### Automated Tests
All comprehensive tests still pass:
- ✅ Single bit save/load
- ✅ Multiple bits save/load
- ✅ Modify loaded avatar
- ✅ Multiple save/load cycles

### Manual Testing Required
Please test these scenarios:

1. **Open Editor from My Avatars**
   - Go to /avatars
   - Click "Open Editor" on "Super Robo"
   - ✅ Verify: All bits load correctly

2. **Quick Load (Ctrl+B)**
   - In editor, press Ctrl+B
   - Click "Super Robo"
   - ✅ Verify: All bits load correctly

3. **Transform Persistence**
   - Load "Super Robo"
   - Transform "mech_span_00003"
   - Save
   - Clear (New button)
   - Quick Load "Super Robo" again
   - ✅ Verify: Transforms are preserved

## Key Insight

**Always wait for skeleton initialization before loading avatars in UI code.**

The skeleton loads asynchronously when the `<Skeleton>` component mounts. Any code that calls `hydrateStore()` or `loadAvatarFromJSON()` MUST wait for skeleton initialization, otherwise bits will be filtered out as invalid.

Use `hydrateStoreAsync()` in all UI code paths. The synchronous `hydrateStore()` should only be used internally or in test helpers where skeleton initialization is already guaranteed.

## See Also

- [tests/MANUAL_TEST_AVATAR_LOADING.md](tests/MANUAL_TEST_AVATAR_LOADING.md) - Manual test procedures
- [docs/save-load-test-fix.md](docs/save-load-test-fix.md) - Original test fix documentation
