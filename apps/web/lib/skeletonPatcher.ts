/**
 * Skeleton Patcher
 *
 * Applies structural re-parenting fixes to the live THREE.js skeleton so that
 * the export validator passes. World-space transforms are preserved — only the
 * local transform and parent link are changed.
 *
 * Each `SkeletonPatch` describes a single independent fix that can be offered
 * to the user as a one-click repair in the ExportGLBModal.
 *
 * Usage flow:
 *   1. Collect applicable patches that match observed validation errors.
 *   2. User clicks "Auto-fix" → `applySkeletonPatches(bones, patches)` is called.
 *   3. Validation is re-run; download proceeds if now clean.
 *
 * Important: these patches mutate the live skeleton in the Three.js scene that
 * was synthesised from `getBoneObjects()`. They do NOT touch the source GLB or
 * any on-disk asset.
 */

import * as THREE from 'three'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A named structural repair that can be applied to a skeleton.
 * Carries the rule ID it fixes so the UI can match it to a ValidationIssue.
 */
export interface SkeletonPatch {
  /** Matches the `rule` field on a ValidationIssue */
  ruleId: string
  /** Short human-readable label shown in the fix button */
  label: string
  /** One-sentence description of what the fix does */
  description: string
  /**
   * Apply the fix. Returns true if something was changed, false if the
   * structure was already correct or the required bones were not found.
   */
  apply: (boneMap: Map<string, THREE.Object3D>) => boolean
}

// ---------------------------------------------------------------------------
// World-space re-parent helper
// ---------------------------------------------------------------------------

/**
 * Re-parents `child` under `newParent`, preserving the child's world-space
 * position, rotation, and scale.
 *
 * THREE's built-in `attach()` does exactly this: it calls
 *   newParent.attach(child)
 * which is equivalent to:
 *   1. Compute child's world matrix.
 *   2. Remove child from its current parent.
 *   3. Add child to newParent.
 *   4. Decompose the relative matrix from newParent's inverse × child's world
 *      matrix back into child.position / child.quaternion / child.scale.
 */
function reparentPreservingWorld(
  child: THREE.Object3D,
  newParent: THREE.Object3D
): void {
  // Ensure all world matrices are up-to-date before the reparent.
  child.updateWorldMatrix(true, false)
  newParent.updateWorldMatrix(true, false)

  // attach() handles the world-space preservation internally.
  newParent.attach(child)
}

// ---------------------------------------------------------------------------
// VRChat-specific patches
// ---------------------------------------------------------------------------

/**
 * Returns the set of patches relevant to VRChat humanoid requirements.
 * This function is cheap — it creates patch descriptors but does not touch
 * the skeleton until `applySkeletonPatches` is called.
 */
export function buildVRChatPatches(): SkeletonPatch[] {
  return [
    // -----------------------------------------------------------------------
    // Neck → Chest
    // The validator looks for Chest in order: Spine1, Spine2, Chest.
    // If the skeleton has Spine1 as Chest but Neck is a child of Spine2,
    // move Neck up to Spine1.
    // -----------------------------------------------------------------------
    {
      ruleId: 'neck-parent',
      label: 'Move Neck → Chest',
      description:
        'Re-parents the Neck bone directly under the Chest bone (Spine1/Spine2), preserving world-space position.',
      apply(boneMap) {
        const neck = boneMap.get('Neck')
        if (!neck) return false

        const chest = resolveChest(boneMap)
        if (!chest) return false

        if (neck.parent === chest) return false   // already correct

        reparentPreservingWorld(neck, chest)
        return true
      },
    },

    // -----------------------------------------------------------------------
    // LeftShoulder → Chest
    // -----------------------------------------------------------------------
    {
      ruleId: 'LeftShoulder-parent',
      label: 'Move LeftShoulder → Chest',
      description:
        'Re-parents LeftShoulder directly under the Chest bone, preserving world-space position.',
      apply(boneMap) {
        const bone = boneMap.get('LeftShoulder')
        if (!bone) return false

        const chest = resolveChest(boneMap)
        if (!chest) return false

        if (bone.parent === chest) return false

        reparentPreservingWorld(bone, chest)
        return true
      },
    },

    // -----------------------------------------------------------------------
    // RightShoulder → Chest
    // -----------------------------------------------------------------------
    {
      ruleId: 'RightShoulder-parent',
      label: 'Move RightShoulder → Chest',
      description:
        'Re-parents RightShoulder directly under the Chest bone, preserving world-space position.',
      apply(boneMap) {
        const bone = boneMap.get('RightShoulder')
        if (!bone) return false

        const chest = resolveChest(boneMap)
        if (!chest) return false

        if (bone.parent === chest) return false

        reparentPreservingWorld(bone, chest)
        return true
      },
    },
  ]
}

// ---------------------------------------------------------------------------
// Resolver helpers
// ---------------------------------------------------------------------------

/**
 * Resolves the "Chest" bone using the same priority order the VRChat validator
 * uses: Spine1 → Spine2 → Chest.
 */
function resolveChest(boneMap: Map<string, THREE.Object3D>): THREE.Object3D | null {
  for (const name of ['Spine1', 'Spine2', 'Chest'] as const) {
    const b = boneMap.get(name)
    if (b) return b
  }
  return null
}

// ---------------------------------------------------------------------------
// Batch apply
// ---------------------------------------------------------------------------

/**
 * Applies a list of patches to the skeleton described by `boneMap`.
 * Returns the number of patches that actually changed the skeleton.
 *
 * @param boneMap  Map from bone name → THREE.Object3D (from getBoneObjects())
 * @param patches  List of patches to apply (typically from buildVRChatPatches())
 */
export function applySkeletonPatches(
  boneMap: Map<string, THREE.Object3D>,
  patches: SkeletonPatch[]
): number {
  let changed = 0
  for (const patch of patches) {
    if (patch.apply(boneMap)) {
      changed++
      console.log(`[skeletonPatcher] Applied "${patch.label}"`)
    }
  }
  return changed
}

/**
 * Returns only the patches whose ruleId matches at least one of the provided
 * validation error rule IDs.  Use this to filter the full patch list down to
 * only the fixes relevant to the current error set.
 */
export function matchingPatches(
  patches: SkeletonPatch[],
  errorRuleIds: string[]
): SkeletonPatch[] {
  const ruleSet = new Set(errorRuleIds)
  return patches.filter((p) => ruleSet.has(p.ruleId))
}
