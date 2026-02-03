/**
 * Code Review: Avatar Save/Load with isDirty Flag
 * 
 * CHANGES SUMMARY:
 * ===============
 * 
 * 1. Replaced `_isNewlyPlaced` with `isDirty` flag in BitInstance interface
 *    - Purpose: Track whether a bit needs world-to-local transform calculation
 *    - Values:
 *      * true: Newly placed bit, needs calculation
 *      * false: Transform already in local space (after user edit)
 *      * undefined: Loaded from JSON, already in local space
 * 
 * 2. Updated avatarStore.ts:
 *    - placeBit(): Sets isDirty=true for new bits
 *    - updateBitPosition/Rotation/Scale(): Sets isDirty=false after transform update
 *    - This ensures bits are marked clean after being transformed by user
 * 
 * 3. Updated TransformableBit.tsx:
 *    - Changed check from `!_isNewlyPlaced` to `isDirty !== true`
 *    - Logic: If isDirty is false or undefined, apply transforms directly
 *    - If isDirty is true, perform world-to-local conversion
 * 
 * 4. avatarSerializer.ts (no changes needed):
 *    - Already excludes isDirty from serialized JSON (not in schema)
 *    - Loaded bits automatically have isDirty=undefined
 * 
 * FLOW DIAGRAM:
 * =============
 * 
 * NEW BIT PLACEMENT:
 * 1. User places bit → placeBit() called
 * 2. BitInstance created with isDirty=true, transform=[0,0,0]
 * 3. TransformableBit renders, sees isDirty=true
 * 4. Performs world-to-local calculation to position at bone
 * 5. Bit appears at bone location in scene
 * 
 * USER TRANSFORMS BIT:
 * 1. User drags transform controls
 * 2. updateBitPosition/Rotation/Scale() called
 * 3. Sets isDirty=false (transform now in local space)
 * 4. Bit moves correctly relative to bone
 * 
 * SAVE AVATAR:
 * 1. serializeAvatar() called
 * 2. Maps BitInstance[] to BitInstanceSchema[]
 * 3. Excludes isDirty flag (not in schema)
 * 4. JSON contains only: id, bitId, jointId, transform, material
 * 
 * LOAD AVATAR:
 * 1. deserializeAvatar() parses JSON
 * 2. hydrateStore() creates BitInstance[] from schema
 * 3. No isDirty flag set (undefined)
 * 4. loadAvatar() puts bits in store
 * 5. TransformableBit renders, sees isDirty=undefined (≠ true)
 * 6. Applies stored transforms directly (no conversion)
 * 7. Bits appear at correct saved positions
 * 
 * EDGE CASES HANDLED:
 * ===================
 * 
 * 1. Bit at origin [0,0,0]:
 *    - Old bug: Would incorrectly trigger world-to-local conversion
 *    - New fix: isDirty=undefined, applies [0,0,0] directly
 * 
 * 2. Multiple save/load cycles:
 *    - isDirty remains undefined through all loads
 *    - Transforms stable across cycles
 * 
 * 3. Load → Modify → Save → Load:
 *    - Load: isDirty=undefined (clean)
 *    - Modify: isDirty=false (still clean)
 *    - Save: isDirty excluded from JSON
 *    - Load: isDirty=undefined again (clean)
 *    - Result: Modified transforms preserved
 * 
 * TEST COVERAGE:
 * ==============
 * 
 * avatar-save-load-transforms.spec.ts:
 * - Tests single bit placement, transform, save, load
 * - Verifies exact transform values preserved
 * 
 * avatar-save-load-comprehensive.spec.ts:
 * - Single bit cycle
 * - Multiple bits with different transforms
 * - Modify loaded avatar (load → edit → save → load)
 * - Multiple save/load cycles (stability test)
 * 
 * VERIFICATION CHECKLIST:
 * =======================
 * 
 * ✓ Interface updated with isDirty flag
 * ✓ New bits marked isDirty=true
 * ✓ Transformed bits marked isDirty=false
 * ✓ Serializer excludes isDirty (not in schema)
 * ✓ Loaded bits have isDirty=undefined
 * ✓ TransformableBit checks isDirty !== true
 * ✓ Console logging added for debugging
 * ✓ Tests created for comprehensive coverage
 * ✓ Build succeeds without errors
 * 
 * POTENTIAL ISSUES TO WATCH:
 * ===========================
 * 
 * 1. Mirrored bits: Need to ensure isDirty is handled correctly
 *    - Check mirrorBitInstance() function
 *    - Should mirrored bits be isDirty=true or false?
 *    - Recommendation: Set isDirty=true for safety
 * 
 * 2. Undo/redo: History system may need isDirty consideration
 *    - When undoing to a clean bit, should it stay clean?
 *    - Currently not explicitly handled
 * 
 * 3. Copy/paste bits (if implemented): Set isDirty=true
 * 
 * NEXT STEPS:
 * ===========
 * 
 * 1. Run comprehensive tests
 * 2. Manual testing in browser
 * 3. Check mirror functionality
 * 4. Verify undo/redo works correctly
 * 5. Test with real-world avatar scenarios
 */

console.log('Code review complete. See comments above.')
