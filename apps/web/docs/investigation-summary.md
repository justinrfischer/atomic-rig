# Transform Save/Load Bug - Investigation Summary

## Current Status
The initial fix (removing `instance.transform.position` from useEffect dependencies and adding change detection) did NOT resolve the issue. The bug persists.

## What We've Done
1. ✅ Added comprehensive logging to track transforms through the pipeline
2. ✅ Added value-change detection in second useEffect
3. ✅ Removed problematic dependency arrays
4. ❌ But the bug still exists

## Why the Test Didn't Catch It
The automated test uses `updateBitTransforms()` helper which directly updates the store. This bypasses the actual UI flow:
- **Test flow**: Helper → Store update → Serialize → Deserialize → Hydrate
- **Real UI flow**: TransformControls → THREE.js group → handleChange → Store update → Serialize → Deserialize → Hydrate

The bug might be in the TransformControls → THREE.js → handleChange step.

## Possible Root Causes

### 1. Transform Controls Issue
- TransformControls might be modifying rotation values in unexpected ways
- THREE.js Euler angles might be normalized differently
- `handleChange` might be reading stale values from groupRef

### 2. React Timing Issue
- Store update happens, triggers re-render
- Second useEffect runs and overwrites with old values before `handleChange` completes
- Race condition between `handleChange` calls and React renders

### 3. Reference/Cloning Issue
- Arrays not being properly cloned somewhere
- Shared references causing mutations
- `...bit.transform` spread not creating deep copy

### 4. Save Timing Issue
- User saves while `handleChange` is still firing
- Last transform update hasn't propagated to store yet
- Navbar's `placedBits` selector returns stale data

### 5. Load/Hydrate Issue
- Transforms are saved correctly but loaded incorrectly
- First useEffect applying wrong transforms during parenting
- Second useEffect overwriting with original values

## Next Steps for User

### Critical: Manual Testing with Logging
Follow [DEBUG_INSTRUCTIONS.md](./DEBUG_INSTRUCTIONS.md) and report:

1. **During rotation drag**: What rotation Y values appear in console?
2. **When you stop dragging**: What's the final handleChange rotation Y?
3. **When you click Save**: 
   - What rotation Y is in `[Navbar] handleSaveToCollection`?
   - What rotation Y is in `[serializeAvatar]`?
   - Does it match the final handleChange value?
4. **After reload**:
   - What rotation Y is in `[hydrateStore]`?
   - What rotation Y is in `[TransformableBit] Parenting`?
   - Does it match the saved value?
5. **Visually**: Does the bit appear at the rotated angle or original angle?

### Check localStorage
```javascript
const keys = Object.keys(localStorage).filter(k => k.startsWith('avatar_'))
const json = localStorage.getItem('avatar_YOUR_ID')
const avatar = JSON.parse(json)
const bit = avatar.bits.find(b => b.bitId === 'mech_span_00003' && b.jointId === 'LeftLeg')
console.log('In localStorage:', bit.transform.rotation)
```

### Check Store vs THREE.js
After rotating but before saving:
```javascript
// Store value
const h = window.__AVATAR_TEST_HELPERS__
const storeRot = h.getBitTransforms('INSTANCE_ID').rotation

// THREE.js value - need to add this helper
// In EditorContent, expose:
// getThreeJSRotation: (instanceId) => {
//   const scene = ... 
//   find group with userData.instanceId === instanceId
//   return group.rotation as [x, y, z]
// }
```

## Potential Fixes to Try

### If issue is in handleChange:
- Debounce/throttle handleChange calls
- Only update store on dragEnd, not during drag
- Clone values more carefully

### If issue is in useEffect:
- Remove transform arrays from dependencies entirely
- Use useRef to track if actively dragging
- Skip second useEffect during transform operation

### If issue is in timing:
- Add async/await to ensure store updates complete
- Use Zustand subscriptions instead of selectors
- Force React flush before save

### If issue is in THREE.js:
- Normalize Euler angles before storing
- Use Quaternions instead of Euler
- Deep clone rotation values

## Files to Review
- [TransformableBit.tsx](../components/three/TransformableBit.tsx) - handleChange, useEffects
- [avatarStore.ts](../lib/avatarStore.ts) - updateBitRotation
- [Navbar.tsx](../components/editor/Navbar.tsx) - handleSaveToCollection
- [avatarSerializer.ts](../lib/avatarSerializer.ts) - serializeAvatar, hydrateStore

## What Changed
See [transform-save-load-bug-fix.md](../docs/transform-save-load-bug-fix.md) for attempted fix details.
