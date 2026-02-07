# Manual Testing Instructions: Bit Auto-Position & Auto-Rotation

## Setup
1. Open http://localhost:3000 in browser
2. Open browser console (F12)
3. Wait for skeleton to load (green joint spheres appear)

## Test 1: Auto-Position to Joint Pivot

### Steps:
1. Select a bit from the Bit Library (e.g., "sunglasses")
2. Click on the "Head" joint sphere in the viewport
3. Look at console logs

### Expected Console Output:
```
[TransformableBit sunglasses] Dirty bit - calculating world-to-local conversion
[TransformableBit sunglasses] Bone world position: { x: 0, y: 1.5, z: 0 }  (approximate)
[TransformableBit sunglasses] Stored offset: [0, 0, 0]
[TransformableBit sunglasses] Intended world position: { x: 0, y: 1.5, z: 0 }
```

### Expected Visual Result:
- ✅ Bit appears at the Head joint location (not at world origin)
- ✅ Bit moves with the head during animation
- ✅ Bit is correctly parented to the bone

### If bit is NOT at joint:
- Check console for "Bone world position" - this should match the joint sphere location
- Check "Stored offset" - should be [0, 0, 0]
- Check "Intended world position" - should equal bone world position

## Test 2: Auto-Rotation Along Bone Direction

### Steps:
1. Select a bit from the Bit Library
2. Click on "LeftArm" joint (shoulder area)
3. Look at console logs

### Expected Console Output:
```
[placeBit] Auto-rotation for LeftArm: {
  direction: { x: 0.7, y: -0.3, z: 0 },  (approximate - points to LeftForeArm)
  rotation: [0, 0, 1.2]  (euler angles in radians)
}
```

### Expected Visual Result:
- ✅ Bit is oriented along the arm bone (pointing towards elbow)
- ✅ Bit's "up" direction aligns with bone direction
- ⚠️ May need adjustment depending on bit's default orientation

## Test 3: Different Joint Types

### Test on these joints:
1. **Head** (no children → rotation [0,0,0])
2. **Spine** (has Spine1 child → should orient upward)
3. **LeftHand** (has finger children → should orient along hand)
4. **LeftFoot** (has LeftToeBase child → should orient forward)

### Expected:
- Joints with children: Bits orient along bone direction
- Joints without children: Bits have no rotation ([0,0,0])

## Debugging Commands

If something looks wrong, run these in console:

```javascript
// Get current bone positions
const { getBone } = require('@/lib/skeleton')
const bone = getBone('Head')
console.log('Head bone:', bone.position, bone.children)

// Get placed bits
const store = window.__avatarStore?.getState()
console.log('Placed bits:', store.placedBits)

// Check Three.js scene
const scene = document.querySelector('canvas')?.__THREE_SCENE__
scene?.traverse(obj => {
  if (obj.isBone) {
    const pos = new THREE.Vector3()
    obj.getWorldPosition(pos)
    console.log(obj.name, 'world pos:', pos)
  }
})
```

## Known Issues to Watch For

1. **Bit at world origin (0,0,0)**: 
   - Issue: Offset calculation is wrong
   - Solution: Verify boneObject.getWorldPosition() is being used

2. **Bit not rotating**:
   - Issue: Bone has no children, or child direction calculation is wrong
   - Solution: Check console for auto-rotation calculation

3. **Bit flying away**:
   - Issue: World-to-local conversion is adding instead of using offset correctly
   - Solution: Verify intendedWorld = boneWorld + [0,0,0]

4. **Bit rotation is wrong**:
   - Issue: Bit's default orientation doesn't match expected +Y up vector
   - Solution: May need to adjust reference vector based on bit type
