# Transform Save/Load Bug Fix

## Problem
User reported that when changing the rotation Y on a bit (specifically "LeftLeg" - "mech_span_00003" in the "robo check" avatar), saving, and then reloading, the rotation would revert to its original value as if the change was never saved.

## Root Cause
The issue was in [TransformableBit.tsx](../components/three/TransformableBit.tsx) component's React useEffect dependency arrays.

### Specific Issues:

1. **First useEffect (parenting)** - Line 183:
   - Had `instance.transform.position` in dependency array
   - This caused the effect to re-run every time ANY transform changed (position, rotation, or scale)
   - Arrays are compared by reference in React, so even if values were the same, new array objects triggered re-runs
   - This created unnecessary re-parenting checks and potential race conditions

2. **Second useEffect (applying transforms)** - Line 222:
   - Had all three transform arrays (`position`, `rotation`, `scale`) in dependencies
   - When user dragged transform controls, `handleChange` updated ALL three transforms (even if only one changed)
   - This created new array references in the store
   - The effect would then re-apply these transforms to the THREE.js objects
   - This could fight with the transform controls during dragging
   - No check to see if transforms actually changed before applying

## Solution

### Change 1: First UseEffect - Remove Transform Dependencies
**File:** [TransformableBit.tsx](../components/three/TransformableBit.tsx) Line 183

**Before:**
```typescript
}, [boneObject, bone, instance.id, instance.jointId, instance.transform.position, updateBitPosition, isParented])
```

**After:**
```typescript
}, [boneObject, bone, instance.id, instance.jointId, updateBitPosition, updateBitRotation, updateBitScale])
```

**Why:** Removed `instance.transform.position` and `isParented` as they were causing unnecessary re-runs. The effect only needs to run when the bit's identity changes (id, jointId) or when the bone changes.

### Change 2: Second UseEffect - Add Change Detection
**File:** [TransformableBit.tsx](../components/three/TransformableBit.tsx) Lines 185-222

**Added:** Value comparison before applying transforms:

```typescript
// Check if transforms are actually different to avoid unnecessary updates
const currentPos = groupRef.current.position
const currentRot = groupRef.current.rotation
const currentScale = groupRef.current.scale

const posChanged = Math.abs(currentPos.x - instance.transform.position[0]) > 0.0001 ||
                  Math.abs(currentPos.y - instance.transform.position[1]) > 0.0001 ||
                  Math.abs(currentPos.z - instance.transform.position[2]) > 0.0001
const rotChanged = Math.abs(currentRot.x - instance.transform.rotation[0]) > 0.0001 ||
                  Math.abs(currentRot.y - instance.transform.rotation[1]) > 0.0001 ||
                  Math.abs(currentRot.z - instance.transform.rotation[2]) > 0.0001
const scaleChanged = Math.abs(currentScale.x - instance.transform.scale[0]) > 0.0001 ||
                    Math.abs(currentScale.y - instance.transform.scale[1]) > 0.0001 ||
                    Math.abs(currentScale.z - instance.transform.scale[2]) > 0.0001

if (!posChanged && !rotChanged && !scaleChanged) {
  // Transforms haven't actually changed, skip update
  return
}
```

**Why:** This prevents the effect from overwriting THREE.js object transforms when they're already at the correct values. This is crucial during transform control dragging, where the effect would previously fight with the user's input.

### Change 3: Enhanced Logging
Added console.log statements to track:
- When bits are parented (clean vs dirty)
- When handleChange updates the store
- When loaded transforms are applied
- When effects are skipped

This makes debugging easier in the future.

## How It Works Now

### Save Flow:
1. User drags transform control → `handleChange` fires
2. `handleChange` calls `updateBitRotation` (and position/scale)
3. Store updates with new transform values and sets `isDirty: false`
4. React re-renders TransformableBit
5. Second useEffect checks if transforms differ from current THREE.js values
6. If different → applies them; if same → skips (prevents fighting with controls)
7. User clicks Save
8. `serializeAvatar` captures current `placedBits` from store (with updated transforms)
9. Avatar saved to localStorage

### Load Flow:
1. User reloads avatar
2. `hydrateStore` creates BitInstance objects WITHOUT `isDirty` field (undefined)
3. Store updated with new bits
4. TransformableBit components mount
5. First useEffect runs, sees `isDirty !== true`, applies transforms directly, then parents to bone
6. Second useEffect runs ONLY if transforms differ from THREE.js objects
7. Bit appears at correct saved position/rotation/scale

## Testing

### Manual Test:
Follow the steps in [MANUAL_TEST_TRANSFORM_BUG.md](./MANUAL_TEST_TRANSFORM_BUG.md)

### Automated Test:
Run: `npx playwright test tests/simple-transform-test.spec.ts --headed`

## Verification
The fix ensures that:
1. ✅ Transforms are saved correctly to localStorage
2. ✅ Transforms are loaded and applied correctly when reloading
3. ✅ Transform controls don't fight with React effects during dragging
4. ✅ Undo/redo still works (effects still apply transforms when store changes)
5. ✅ No unnecessary re-renders or re-parenting

## Files Changed
- [components/three/TransformableBit.tsx](../components/three/TransformableBit.tsx)

## Related Documentation
- [save-load-fix-summary.md](../docs/save-load-fix-summary.md) - Original isDirty flag system
- [save-load-code-review.md](../docs/save-load-code-review.md) - Code review of save/load flow
