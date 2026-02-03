# Manual Test: Super Robo Transform Persistence

## Purpose
Test that transform changes to the "Super Robo" avatar are being saved and loaded correctly with diagnostic logging.

## Diagnostic Logging Added
- `[serializeAvatar]` logs show what transforms are being saved
- `[hydrateStore]` logs show what transforms are being loaded
- Logs include bit ID, instance ID, transform values, and `isDirty` flag

## Test Steps

### 1. Load Super Robo
1. Start the app: `npm run dev`
2. Open browser to `http://localhost:3000`
3. Open browser console (F12 → Console tab)
4. From "My Avatars" page, click "Open Editor" on "Super Robo"
   - OR use Quick Load sidebar to load "Super Robo"
5. **Check Console**: Look for `[hydrateStore] Loading bits:` log
   - Note the transforms for `mech_span_00003`
   - Note if `isDirty` is `undefined` (should be - loaded bits don't have isDirty set)

### 2. Modify Transform
1. Select the `mech_span_00003` bit (click on it in viewport)
2. Use transform controls to move/rotate/scale it
3. **Check Console**: No logs yet - updateBit functions don't log
4. Note the new position/rotation/scale visually

### 3. Save
1. Click the "Save" button in the navbar
2. Wait for "Avatar saved" toast
3. **Check Console**: Look for `[serializeAvatar] Saving bits:` log
   - Find `mech_span_00003` in the array
   - **Verify the transform matches what you set**
   - Note if `isDirty` is `false` (should be - transforms were applied)

### 4. Clear and Reload
1. Click "New" to clear the editor
2. Confirm discarding changes
3. Use Quick Load to load "Super Robo" again
4. **Check Console**: Look for `[hydrateStore] Loading bits:` log
   - Find `mech_span_00003` in the array
   - **Verify the transform matches what you saved**
   - The bit should appear in the same position/rotation/scale as step 2

## Expected Results
- ✅ Step 1: Bits load with their saved transforms
- ✅ Step 2: Transform controls work and change the bit visually
- ✅ Step 3: Save logs show the NEW transforms (not the old ones)
- ✅ Step 4: Load logs show the SAVED transforms, bit appears in new position

## If Test FAILS
Look for these issues:

### Issue A: Saved transforms are [0,0,0]
**Symptom**: Step 3 logs show position: [0,0,0] instead of your changes
**Cause**: Transforms not being applied to store before save
**Debug**: Add console.log in TransformableBit handleChange function

### Issue B: Loaded transforms don't match saved
**Symptom**: Step 4 logs show different values than step 3
**Cause**: localStorage not persisting or wrong avatar being loaded
**Debug**: Check localStorage in DevTools → Application → Local Storage

### Issue C: Bit appears in wrong position despite correct logs
**Symptom**: Logs show correct transforms but bit is in wrong place
**Cause**: `isDirty` flag or parenting logic issue
**Debug**: Check if isDirty is set correctly (should be undefined on load)

## Collect Console Logs
Copy ALL console output from steps 1-4 and share it. Look for:
- `[hydrateStore] Loading bits:` (steps 1 and 4)
- `[serializeAvatar] Saving bits:` (step 3)
- `[TransformableBit]` logs (parenting process)
- Any errors or warnings

## Additional Test: Check localStorage
After step 3 (save), check localStorage:
1. Open DevTools → Application → Local Storage → `http://localhost:3000`
2. Find the key for Super Robo (starts with `avatar_`)
3. Copy the value and paste into a JSON formatter
4. Find `mech_span_00003` in the bits array
5. Verify its transform matches what you set

## Quick Test (Automated)
The diagnostic test can also help:
```bash
npm test -- debug-super-robo.spec.ts
```

This test:
- Creates a bit
- Applies transforms  
- Saves to JSON
- Clears store
- Loads from JSON
- Verifies transforms match

If this passes but manual test fails, the issue is in the UI flow (not the serialization).
