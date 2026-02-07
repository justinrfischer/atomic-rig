# Manual Test for Transform Save/Load Bug

## Setup
1. Open http://localhost:3000 in browser
2. Open browser console (F12)

## Test Steps

### Step 1: Create Test Avatar
```javascript
// In browser console
const h = window.__AVATAR_TEST_HELPERS__

// Wait for skeleton
await h.waitForSkeleton()

// Clear any existing avatar
h.clearStore()

// Place a bit on LeftLeg
const instanceId = h.placeBit('mech_span_00003', 'LeftLeg')
console.log('Placed bit:', instanceId)

// Check initial rotation
const initial = h.getBitTransforms(instanceId)
console.log('Initial rotation Y:', initial.rotation[1])
```

### Step 2: Modify Rotation
```javascript
// Get the instance ID from store
const bits = h.getAllBitIds()
const leftLegBit = bits.find(b => b.jointId === 'LeftLeg' && b.bitId === 'mech_span_00003')
console.log('Found bit:', leftLegBit)

// Update rotation Y (add 0.5 radians = ~28.6 degrees)
const current = h.getBitTransforms(leftLegBit.id)
const newRotation = [
  current.rotation[0],
  current.rotation[1] + 0.5,  // Add 0.5 radians to Y rotation
  current.rotation[2]
]

h.updateBitTransforms(leftLegBit.id, { rotation: newRotation })

// Verify update
const after = h.getBitTransforms(leftLegBit.id)
console.log('After update rotation Y:', after.rotation[1])
console.log('Expected:', newRotation[1])
console.log('Difference:', Math.abs(after.rotation[1] - newRotation[1]))
```

### Step 3: Save Avatar
```javascript
// Save avatar
const json = h.serializeCurrentAvatar()
const parsed = JSON.parse(json)

// Check what's in the JSON
const bitInJSON = parsed.bits.find(b => b.instanceId === leftLegBit.id)
console.log('Saved rotation Y:', bitInJSON.transform.rotation[1])
console.log('Expected:', newRotation[1])

// Simulate saving to collection (just for testing - normally use Save button)
localStorage.setItem('avatar_test_robo', json)
console.log('Saved to localStorage as avatar_test_robo')
```

### Step 4: Reload Avatar
```javascript
// Load from localStorage
const savedJSON = localStorage.getItem('avatar_test_robo')
if (!savedJSON) {
  console.error('Avatar not found!')
} else {
  // Clear store
  h.clearStore()
  
  // Wait a moment for React to update
  await new Promise(resolve => setTimeout(resolve, 500))
  
  // Load avatar
  await h.loadAvatarFromJSON(savedJSON)
  
  // Wait for bits to render
  await new Promise(resolve => setTimeout(resolve, 1000))
  
  // Check if rotation persisted
  const reloaded = h.getBitTransforms(leftLegBit.id)
  console.log('Reloaded rotation Y:', reloaded.rotation[1])
  console.log('Expected:', newRotation[1])
  console.log('Difference:', Math.abs(reloaded.rotation[1] - newRotation[1]))
  
  if (Math.abs(reloaded.rotation[1] - newRotation[1]) < 0.001) {
    console.log('✅ SUCCESS: Rotation persisted correctly!')
  } else {
    console.error('❌ BUG: Rotation did not persist!')
    console.error('Expected:', newRotation[1])
    console.error('Got:', reloaded.rotation[1])
  }
}
```

## Expected Result
The rotation Y value should persist across save/reload. If the bug exists, the rotation will revert to its original value.

## Debugging
Check the browser console for these log messages:
- `[TransformableBit mech_span_00003] Parenting to LeftLeg` - Shows initial parenting
- `[TransformableBit mech_span_00003] handleChange - updating store` - Shows transform control updates
- `[TransformableBit mech_span_00003] Applying loaded transforms` - Shows when loaded transforms are applied

If you see the "Applying loaded transforms" message with the wrong rotation value, that's where the bug is occurring.
