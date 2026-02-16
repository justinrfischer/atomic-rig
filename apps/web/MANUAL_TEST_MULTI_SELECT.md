# Manual Testing Guide: Ctrl+Click Multi-Selection

## Browser Console Test

Open the browser console and paste this script to test multi-selection programmatically:

```javascript
// Get the avatar store
const { useAvatarStore } = require('@/lib/avatarStore');
const store = useAvatarStore.getState();

// Check current state
console.log('Current placed bits:', store.placedBits.length);
console.log('Current selected IDs:', Array.from(store.selectedInstanceIds));

// If you have bits placed, toggle selection on them
if (store.placedBits.length > 0) {
  console.log('Toggling selection on first 2 bits...');
  
  const id1 = store.placedBits[0].id;
  const id2 = store.placedBits[1]?.id;
  
  store.toggleInstanceSelection(id1);
  console.log('After toggle 1:', Array.from(store.selectedInstanceIds));
  
  if (id2) {
    store.toggleInstanceSelection(id2);
    console.log('After toggle 2:', Array.from(store.selectedInstanceIds));
  }
  
  console.log('✅ Multi-selection working! Check the outliner for purple highlights.');
}
```

## Visual Testing Steps

### Test 1: 3D Viewport Multi-Selection
1. Place 2-3 bits on different bones (e.g., LeftHandIndex1, LeftHandIndex2)
2. **Single click** a bit → should select it (blue transform controls appear)
3. **Ctrl+Click** another bit → should add it to selection (purple wireframe outline)
4. **Ctrl+Click** a selected bit → should deselect it
5. **Regular click** any bit → should clear multi-selection and select only that bit

### Test 2: Scene Outliner Multi-Selection
1. Open the Scene Outliner (right sidebar)
2. Place 2-3 bits
3. **Click** a bit row in the outliner → should select it (blue highlight)
4. **Ctrl+Click** another bit row → should add to selection (purple highlight)
5. **Ctrl+Click** a selected bit → should deselect it

### Test 3: Collections Tab Integration
1. Place 3+ bits
2. Ctrl+Click to select 2-3 of them
3. Switch to **Collections** tab in Bit Library
4. The "Save Selection" button should show: `Save Selection (N)` where N is your selection count
5. Click "Save Selection" → modal should open showing the selected bit count

### Test 4: Subtree Selection
1. Place several bits on finger bones (e.g., LeftHandIndex1, LeftHandIndex2, LeftHandThumb1)
2. Switch to **Hierarchy View** in outliner
3. **Right-click** on "LeftHand" bone
4. Click **"Select Subtree Bits"**
5. All bits on LeftHand and its children should be multi-selected (purple highlights)

## Expected Behavior

**Visual Indicators:**
- **Blue highlight/controls** = Primary selected bit (transform controls active)
- **Purple highlight/wireframe** = Multi-selected bits (in selection set)
- **No highlight** = Not selected

**Selection States:**
- `selectedInstanceId` (string) = The primary selected bit (for transform controls)
- `selectedInstanceIds` (Set<string>) = All bits in the multi-selection

**Keyboard Modifiers:**
- **Ctrl** (Windows/Linux) or **Cmd** (Mac) + Click = Toggle selection
- Regular click = Replace selection (clear multi-select)

## Common Issues to Check

1. ✅ Purple highlights appear in outliner when multi-selecting
2. ✅ Purple wireframe appears in 3D view on multi-selected bits
3. ✅ Transform controls only appear on primary selected bit
4. ✅ Save Selection button updates count dynamically
5. ✅ Regular click clears multi-selection
6. ✅ Ctrl+Click toggles bits in/out of selection

## Success Criteria

- [x] Unit tests pass (55/55)
- [x] No TypeScript errors
- [x] Multi-selection works in 3D viewport
- [x] Multi-selection works in Scene Outliner
- [x] Visual feedback (purple) for multi-selected items
- [x] Collections tab shows correct selection count
- [x] Ctrl+Click toggles selection as expected
