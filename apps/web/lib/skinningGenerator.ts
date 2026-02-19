/**
 * Skinning Generator
 *
 * Converts parented (rigid-transform) meshes into SkinnedMeshes with rigid
 * skin weights — every vertex is fully weighted (1.0) to a single bone.
 *
 * This is mathematically equivalent to bone parenting but expressed as skinning
 * data, which is required for GLB files targeting platforms like VRChat that
 * need all renderers to be SkinnedMeshRenderers sharing one skeleton.
 *
 * Coordinate-space contract:
 *   1.  Geometry vertices are baked into world space (mesh.matrixWorld applied).
 *   2.  The SkinnedMesh is created at the scene root with identity world matrix.
 *   3.  The skeleton's existing bind-inverse matrices are reused (no recalculation).
 *
 * This satisfies the skinning equation for rigid attachment to bone j:
 *
 *   final_world_pos
 *     = bone[j].matrixWorld × bone[j].bindMatrixInverse × bindMatrix × localVertex
 *     = bone[j].matrixWorld × bone[j].bindMatrixInverse × I × worldVertex
 *
 * At bind pose:  bone.matrixWorld × bone.bindMatrixInverse = I
 *   → final_world_pos = worldVertex  ✓ (mesh appears at original position)
 *
 * When animated: bone.matrixWorld changes → mesh tracks bone rigidly  ✓
 */

import * as THREE from 'three'
import type { ExportComponent } from './exportFormatter'

// ---------------------------------------------------------------------------
// Low-level geometry helpers
// ---------------------------------------------------------------------------

/**
 * Generates `skinIndex` and `skinWeight` BufferAttributes for rigid skinning.
 *
 * All `vertexCount` vertices receive:
 *   slot 0 → boneIndex,  weight 1.0
 *   slots 1-3 → 0,       weight 0.0
 *
 * @param vertexCount  Number of vertices in the geometry.
 * @param boneIndex    Index of the target bone in the skeleton's bones array.
 */
export function generateRigidSkinAttributes(
  vertexCount: number,
  boneIndex: number
): { skinIndex: THREE.BufferAttribute; skinWeight: THREE.BufferAttribute } {
  const indexData = new Uint16Array(vertexCount * 4)   // 4 influences per vertex
  const weightData = new Float32Array(vertexCount * 4)

  for (let i = 0; i < vertexCount; i++) {
    indexData[i * 4] = boneIndex   // slot 0 → target bone
    weightData[i * 4] = 1.0        // weight 1.0 (fully rigid)
    // slots 1-3 remain 0 / 0.0 (fill, no influence)
  }

  return {
    skinIndex: new THREE.BufferAttribute(indexData, 4),
    skinWeight: new THREE.BufferAttribute(weightData, 4),
  }
}

/**
 * Bakes a mesh's world-space transform into its geometry vertex positions
 * (and normals / tangents if present), returning a NEW BufferGeometry.
 *
 * The returned geometry has vertices in the same coordinate space as the
 * scene root, making it safe to attach to a SkinnedMesh at the root level.
 *
 * @param mesh  A live Three.js mesh whose matrixWorld is up-to-date.
 */
export function bakeWorldTransformIntoGeometry(mesh: THREE.Mesh): THREE.BufferGeometry {
  // Ensure the matrix chain is current
  mesh.updateMatrixWorld(true)

  const geo = mesh.geometry.clone()

  // Apply the 4×4 world matrix to position and normal attributes
  geo.applyMatrix4(mesh.matrixWorld)

  return geo
}

// ---------------------------------------------------------------------------
// Mesh conversion
// ---------------------------------------------------------------------------

/**
 * Converts a regular Mesh into a SkinnedMesh rigidly weighted to one bone.
 *
 * Steps:
 *   1. Clone and world-bake the source geometry (vertices → world space).
 *   2. Add `skinIndex` / `skinWeight` attributes (all pointing to boneIndex).
 *   3. Create a SkinnedMesh, copy metadata.
 *   4. Bind to the shared skeleton with an identity bind matrix so existing
 *      boneInverses are not recalculated.
 *
 * @param mesh        The source Mesh (must have matrixWorld current).
 * @param boneIndex   Index in skeleton.bones[] for the target bone.
 * @param skeleton    The shared Skeleton from the main SkinnedMesh.
 */
export function rigidSkinMesh(
  mesh: THREE.Mesh,
  boneIndex: number,
  skeleton: THREE.Skeleton
): THREE.SkinnedMesh {
  // 1. World-space geometry
  const geo = bakeWorldTransformIntoGeometry(mesh)
  const vertexCount = geo.attributes.position.count

  // 2. Rigid skin attributes
  const { skinIndex, skinWeight } = generateRigidSkinAttributes(vertexCount, boneIndex)
  geo.setAttribute('skinIndex', skinIndex)
  geo.setAttribute('skinWeight', skinWeight)

  // 3. Create SkinnedMesh — place at scene root (identity transform)
  const skinnedMesh = new THREE.SkinnedMesh(geo, mesh.material)
  skinnedMesh.name = mesh.name || `skinned_${boneIndex}`
  skinnedMesh.userData = { ...mesh.userData, rigidBoneIndex: boneIndex }
  // Position / rotation / scale stay at identity (vertices are world-space)

  // 4. Bind with explicit identity bind matrix to preserve existing skeleton
  //    boneInverses (no recalculation side-effect).
  skinnedMesh.bind(skeleton, new THREE.Matrix4())

  return skinnedMesh
}

// ---------------------------------------------------------------------------
// Component-list converter (used by the formatter)
// ---------------------------------------------------------------------------

/**
 * Converts all non-skeleton ExportComponents (parented bit meshes) to
 * SkinnedMeshes with rigid weights, sharing the skeleton from the skeleton
 * component.
 *
 * Components whose boneName doesn't resolve to a bone in the skeleton are left
 * unchanged with a console warning.
 *
 * @param components  The full ExportComponent list (mutated clones returned; originals unchanged).
 */
export function convertParentedMeshesToSkinned(
  components: ExportComponent[]
): ExportComponent[] {
  // -------------------------------------------------------------------------
  // Locate skeleton component and its THREE.Skeleton
  // -------------------------------------------------------------------------
  const skeletonComp = components.find((c) => c.id === 'skeleton')
  if (!skeletonComp) {
    console.warn('[skinningGenerator] No skeleton component found — skipping rigid skin conversion.')
    return components
  }

  const skinnedMesh = skeletonComp.mesh as THREE.SkinnedMesh
  if (!skinnedMesh.isSkinnedMesh || !skinnedMesh.skeleton) {
    console.warn('[skinningGenerator] Skeleton component is not a SkinnedMesh — skipping.')
    return components
  }

  const skeleton = skinnedMesh.skeleton

  // Build bone name → index lookup
  const boneIndexMap = new Map<string, number>()
  skeleton.bones.forEach((bone, idx) => boneIndexMap.set(bone.name, idx))

  // -------------------------------------------------------------------------
  // Convert each non-skeleton bit component
  // -------------------------------------------------------------------------
  return components.map((comp): ExportComponent => {
    // Skeleton and already-skinned meshes: pass through
    if (comp.id === 'skeleton') return comp
    if ((comp.mesh as THREE.SkinnedMesh).isSkinnedMesh) return comp
    if (!comp.boneName) return comp

    const boneIndex = boneIndexMap.get(comp.boneName)
    if (boneIndex === undefined) {
      console.warn(
        `[skinningGenerator] Bone "${comp.boneName}" not found in skeleton for component "${comp.id}" (bitId will be a static mesh in export).`
      )
      return comp
    }

    return {
      ...comp,
      mesh: rigidSkinMesh(comp.mesh as THREE.Mesh, boneIndex, skeleton),
    }
  })
}

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

/**
 * Returns a per-bone summary of how many bit meshes would be weighted to each
 * bone. Useful for debugging / logging before export.
 */
export function summariseRigidSkinAssignments(
  components: ExportComponent[],
  skeleton: THREE.Skeleton
): Map<string, number> {
  const boneIndexMap = new Map<string, number>()
  skeleton.bones.forEach((bone, idx) => boneIndexMap.set(bone.name, idx))

  const counts = new Map<string, number>()
  for (const comp of components) {
    if (comp.id === 'skeleton' || !comp.boneName) continue
    const boneName = comp.boneName
    counts.set(boneName, (counts.get(boneName) ?? 0) + 1)
  }
  return counts
}
