# Manual Test Script for Avatar Loading

## Test 1: Open Editor from My Avatars

1. Go to http://localhost:3000/avatars
2. Click "Open Editor" on any saved avatar (e.g., "Super Robo")
3. ✅ Expected: Avatar bits should load in the editor
4. ✅ Check: Browser console should show:
   - `[EditorContent] avatarId from URL: ...`
   - `[EditorContent] Loading avatar: ...`
   - `[loadAvatarFromCollection] Looking for key: ...`
   - `[EditorContent] Avatar loaded from collection, bits: X`
   - `[EditorContent] Waiting for skeleton...`
   - `[EditorContent] Hydrate result: { success: true, ... }`

## Test 2: Quick Load from Editor

1. Go to http://localhost:3000 (empty editor)
2. Press Ctrl+B (or Cmd+B on Mac) to open Quick Load sidebar
3. Click on "Super Robo" avatar
4. ✅ Expected: Avatar bits should load
5. ✅ Check: Console should show hydrate completing successfully

## Test 3: Modify and Save

1. Load "Super Robo" using either method above
2. Transform a bit (move, rotate, scale)
3. Save the avatar
4. Press "New" to clear
5. Quick Load "Super Robo" again
6. ✅ Expected: The bit transforms should be preserved

## Debug Console Commands

Open browser console and run:

```javascript
// Check what's in localStorage
Object.keys(localStorage).filter(k => k.startsWith('avatar_'))

// Check a specific avatar
const avatarId = 'YOUR_AVATAR_ID_HERE'
const json = localStorage.getItem(`avatar_${avatarId}`)
const avatar = JSON.parse(json)
console.log('Bits:', avatar.bits)

// Check if skeleton is ready
window.__AVATAR_TEST_HELPERS__?.hasBone('Head')

// Check current loaded bits
window.__AVATAR_TEST_HELPERS__?.getAllBitIds()
```

## Expected Behavior

With the fixes:
- `hydrateStoreAsync()` waits for skeleton before loading bits
- All three load paths use the async version:
  1. EditorContent URL parameter loading
  2. AvatarSidebar quick load
  3. Navbar import functionality
- Bits should load consistently every time

## Common Issues

If bits don't load:
1. Check console for errors
2. Verify skeleton initialized: `window.__AVATAR_TEST_HELPERS__?.hasBone('Head')`
3. Check if avatar exists in localStorage
4. Look for "[hydrateStore]" console messages showing why bits were skipped
