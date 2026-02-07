# Debug Instructions for Transform Save/Load Bug

## Setup
The code has been updated with extensive logging. The dev server should auto-compile.

## How to Reproduce and Debug

### Step 1: Open the App
1. Go to http://localhost:3000
2. Open Browser DevTools (F12) → Console tab
3. Clear the console

### Step 2: Load Your "robo check" Avatar
- Use Quick Load (Ctrl/Cmd+B) or open from My Avatars page
- Watch console for loading messages

### Step 3: Select and Rotate the Bit
1. Click on the "mech_span_00003" bit on LeftLeg to select it
2. Press `E` key to enter Rotate mode
3. Drag the green (Y-axis) rotation ring
4. **Watch the console** - you should see:
   ```
   [TransformableBit mech_span_00003@LeftLeg] handleChange: {
     instanceId: "...",
     rotation: [x, NEW_Y_VALUE, z],
     currentStoreRotation: [x, OLD_Y_VALUE, z]
   }
   ```
5. Note the final Y rotation value when you stop dragging

### Step 4: Save the Avatar
1. Click the **Save** button in navbar
2. **Watch the console** - you should see:
   ```
   [Navbar] handleSaveToCollection - current placedBits: [
     { bitId: 'mech_span_00003', rotation: [x, Y_VALUE, z], ... }
   ]
   
   [serializeAvatar] Saving bits: [
     { bitId: 'mech_span_00003', transform: { rotation: [x, Y_VALUE, z] }, ... }
   ]
   
   [Navbar] Serialized avatar bits: [
     { bitId: 'mech_span_00003', rotation: [x, Y_VALUE, z], ... }
   ]
   ```
3. **CRITICAL**: Check if the Y_VALUE in the save logs matches the final rotation from Step 3
   - ✅ If they match → Transform is being saved correctly
   - ❌ If they don't match → BUG IS IN SAVE PATH

### Step 5: Reload the Avatar
1. Click "New" button to clear
2. Quick Load (Ctrl/Cmd+B) the "robo check" avatar again
3. **Watch the console** - you should see:
   ```
   [hydrateStore] Loading bits: [
     { bitId: 'mech_span_00003', transform: { rotation: [x, Y_VALUE, z] }, isDirty: undefined }
   ]
   
   [TransformableBit mech_span_00003] Parenting to LeftLeg: {
     isDirty: undefined,
     transform: { rotation: [x, Y_VALUE, z] }
   }
   
   [TransformableBit mech_span_00003] Clean bit - applying stored transforms directly
   ```
4. **CRITICAL**: Check if the Y_VALUE matches what was saved
   - ✅ If it matches → Transform loaded correctly
   - ❌ If it doesn't → BUG IS IN LOAD PATH

### Step 6: Visual Verification
- Look at the bit in the 3D viewport
- Is it at the rotated angle you set, or back to original?
- Check the Properties Panel - what rotation Y does it show?

## Debug Analysis

### If rotation doesn't save correctly (Step 4):
- Check if `handleChange` logs show the correct final rotation
- Check if there's a delay/mismatch between handleChange and save
- Possible issues:
  - Store update not completing before save
  - Zustand selector returning stale data
  - Multiple renders creating race condition

### If rotation saves but doesn't load correctly (Step 5):
- Check if localStorage has the correct value:
  ```javascript
  const keys = Object.keys(localStorage).filter(k => k.startsWith('avatar_'))
  const json = localStorage.getItem(keys[keys.length-1])
  const avatar = JSON.parse(json)
  console.log('In localStorage:', avatar.bits.find(b => b.bitId === 'mech_span_00003'))
  ```
- Check if hydrateStore is receiving correct data
- Possible issues:
  - hydrateStore not applying transforms correctly
  - TransformableBit useEffect overwriting loaded transforms
  - React re-render timing issue

### If rotation loads but gets overwritten:
- Look for AFTER the "Clean bit" message:
  - `[TransformableBit mech_span_00003] Applying loaded transforms:` 
  - If you see this with WRONG values → second useEffect is the problem
  - If you see this multiple times → effects running too many times

### If you see "Second useEffect skipped":
- Check the reason logged
- If `isDirty: false` but it should be undefined, there's a problem

## Report Back

Please provide:
1. Console logs from all steps
2. The specific Y rotation values at each step
3. Where the mismatch occurs (save or load)
4. Any error messages or unexpected behavior

This will help pinpoint the exact issue.
