# Real UI Test - Manual Steps

## Test the actual user workflow

1. Open http://localhost:3000 in browser
2. Open DevTools Console (F12)

### Step 1: Place a bit
```javascript
// Place a bit on LeftLeg
const h = window.__AVATAR_TEST_HELPERS__
await h.waitForSkeleton()
h.clearStore()
const id = h.placeBit('mech_span_00003', 'LeftLeg')
console.log('Placed bit ID:', id)
```

### Step 2: Select the bit and check initial rotation
- Click on the bit in the 3D viewport to select it
- Look at the Properties Panel on the right
- Note the initial rotation Y value
- OR check in console:
```javascript
const initial = h.getBitTransforms(id)
console.log('Initial rotation Y:', initial.rotation[1])
```

### Step 3: Use Transform Controls to rotate
- Make sure "Rotate" mode is selected (keyboard: E)
- Drag the Y-axis rotation ring (green circle)
- Rotate by a noticeable amount (e.g., 45 degrees)
- Watch the console for `[TransformableBit mech_span_00003] handleChange` messages

### Step 4: Check rotation after dragging
```javascript
const after = h.getBitTransforms(id)
console.log('After drag rotation Y:', after.rotation[1])
```

### Step 5: Save the avatar
- Click the "Save" button in the navbar
- Wait for "Avatar saved" toast notification
- Check console for `[serializeAvatar] Saving bits:` message
- Verify the rotation in the serialized data matches what you see

### Step 6: Check localStorage
```javascript
// Find the avatar in localStorage
const keys = Object.keys(localStorage).filter(k => k.startsWith('avatar_'))
console.log('Avatar keys:', keys)

// Get the most recent one (or find by name)
const key = keys[keys.length - 1]
const json = localStorage.getItem(key)
const avatar = JSON.parse(json)
console.log('Saved avatar bits:', avatar.bits.map(b => ({
  bitId: b.bitId,
  jointId: b.jointId,
  rotation: b.transform.rotation
})))
```

### Step 7: Reload the avatar
- Click "New" button (or refresh page)
- Then Quick Load (Ctrl/Cmd+B) the saved avatar
- OR use console:
```javascript
h.clearStore()
await new Promise(r => setTimeout(r, 500))
const result = await h.loadAvatarFromJSON(json)
await new Promise(r => setTimeout(r, 1000))
```

### Step 8: Check rotation after reload
```javascript
const reloaded = h.getBitTransforms(id)
console.log('Reloaded rotation Y:', reloaded.rotation[1])
console.log('Expected:', after.rotation[1])
console.log('MATCH:', Math.abs(reloaded.rotation[1] - after.rotation[1]) < 0.01)
```

### Step 9: Visual verification
- Look at the bit in the 3D viewport
- Does it appear at the rotated angle you set?
- Or is it back to the original angle?

## What to look for in console

### During drag:
```
[TransformableBit mech_span_00003] handleChange - updating store: {
  position: [...],
  rotation: [x, NEW_Y_VALUE, z],  // <-- Should show changing Y value
  ...
}
```

### During save:
```
[serializeAvatar] Saving bits: [{
  bitId: 'mech_span_00003',
  transform: {
    rotation: [x, FINAL_Y_VALUE, z]  // <-- Should match last handleChange
  },
  ...
}]
```

### During load:
```
[hydrateStore] Loading bits: [{
  bitId: 'mech_span_00003',
  transform: {
    rotation: [x, SAVED_Y_VALUE, z]  // <-- Should match serializeAvatar
  },
  isDirty: undefined
}]

[TransformableBit mech_span_00003] Parenting to LeftLeg: {
  isDirty: undefined,
  transform: { rotation: [x, SAVED_Y_VALUE, z] }
}

[TransformableBit mech_span_00003] Clean bit - applying stored transforms directly
```

## If bug still exists:
Look for:
1. Mismatch between handleChange rotation and serializeAvatar rotation
2. Mismatch between serializeAvatar rotation and localStorage rotation
3. Mismatch between localStorage rotation and hydrateStore rotation
4. Unexpected "[TransformableBit] Applying loaded transforms" after parenting
5. Any error messages or warnings
