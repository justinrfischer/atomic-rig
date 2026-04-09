/**
 * Export Formatter System
 *
 * Applies a pipeline of per-component transforms to the assembled scene before
 * GLB serialization. Each export target defines its own formatter list, making
 * new platform support purely additive.
 */

import * as THREE from 'three'
import type { SkeletonData } from './skeletonLoader'
import { rigidSkinMesh } from './skinningGenerator'
import type { ExportProcessingOptions } from './exportProcessingOptions'

// ---------------------------------------------------------------------------
// Core types
// ---------------------------------------------------------------------------

/** A single assembled component (skeleton mesh or placed bit) in the export scene */
export interface ExportComponent {
  id: string                             // bit instance ID or 'skeleton'
  boneName: string | null                // bone this is attached to (null = root)
  mesh: THREE.Mesh | THREE.SkinnedMesh
  originalName: string
}

/** Mutable metadata accumulated during the formatter pipeline */
export interface FormatterMeta {
  estimatedTriangles: number
  estimatedBones: number
  skinnedMeshCount: number
  staticMeshCount: number
  materialCount: number
  warnings: string[]
}

export interface FormatterContext {
  target: {
    id: string
    label: string
    limits: {
      triangles: number
      bones: number
      skinnedMeshes: number
      materials: number
    }
  }
  avatarName: string
  allComponents: ExportComponent[]
  skeletonData: SkeletonData
  meta: FormatterMeta
  processing: ExportProcessingOptions
}

/** A transform that is applied to each component; returns a (possibly new) component */
export interface ComponentFormatter {
  name: string
  description: string
  /**
   * Called once per component. Return the component (mutated clone) or the
   * original component unchanged. Never mutate in-place if you need the
   * original preserved.
   */
  apply(
    component: ExportComponent,
    context: FormatterContext
  ): ExportComponent
  /**
   * Optional batch transform — receives the full component array and returns a
   * new array (may have fewer or more entries). When present, `apply` is NOT
   * called individually; `applyAll` handles everything.
   */
  applyAll?(components: ExportComponent[], context: FormatterContext): ExportComponent[]
}

// ---------------------------------------------------------------------------
// Pipeline runner
// ---------------------------------------------------------------------------

export function applyFormatters(
  components: ExportComponent[],
  formatters: ComponentFormatter[],
  contextBase: Omit<FormatterContext, 'allComponents' | 'meta'>
): { components: ExportComponent[]; meta: FormatterMeta } {
  const meta: FormatterMeta = {
    estimatedTriangles: 0,
    estimatedBones: 0,
    skinnedMeshCount: 0,
    staticMeshCount: 0,
    materialCount: 0,
    warnings: [],
  }

  let current = [...components]

  for (const formatter of formatters) {
    const ctx: FormatterContext = { ...contextBase, allComponents: current, meta }
    if (formatter.applyAll) {
      current = formatter.applyAll(current, ctx)
    } else {
      current = current.map((comp) => formatter.apply(comp, ctx))
    }
  }

  return { components: current, meta }
}

// ---------------------------------------------------------------------------
// Built-in formatters
// ---------------------------------------------------------------------------

/**
 * Counts triangles and mesh types; populates meta for later validators.
 * Must run before triangle-count validators.
 */
export const estimateTriangleCount: ComponentFormatter = {
  name: 'estimateTriangleCount',
  description: 'Counts triangles and mesh types in the scene; populates FormatterMeta.',
  apply(component, context) {
    const geom = component.mesh.geometry
    if (geom) {
      const triCount = geom.index
        ? geom.index.count / 3
        : (geom.attributes.position?.count ?? 0) / 3
      context.meta.estimatedTriangles += Math.floor(triCount)
    }

    if ((component.mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      context.meta.skinnedMeshCount++
    } else {
      context.meta.staticMeshCount++
    }

    // Count unique materials
    const mats = Array.isArray(component.mesh.material)
      ? component.mesh.material
      : [component.mesh.material]
    // Rough unique-material heuristic: count distinct UUIDs
    context.meta.materialCount += mats.filter(Boolean).length

    return component
  },
}

/**
 * Keeps Mixamo bone names as-is — VRChat SDK auto-maps them in Unity.
 * Override this formatter for platforms that need different naming.
 */
export const normalizeBoneNames: ComponentFormatter = {
  name: 'normalizeBoneNames',
  description: 'Ensures bone names match the target platform convention (Mixamo names kept for VRChat).',
  apply(component) {
    // Mixamo names are already correct for VRChat; no-op for now.
    return component
  },
}

/**
 * Reorders bone children so LowerArm / LowerLeg are first children
 * of UpperArm / UpperLeg, as required by VRChat IK.
 */
export const enforceFirstChildOrder: ComponentFormatter = {
  name: 'enforceFirstChildOrder',
  description: 'Reorders bone children so LowerArm/LowerLeg are first children.',
  apply(component) {
    const skinnedMesh = component.mesh as THREE.SkinnedMesh
    if (!skinnedMesh.isSkinnedMesh || !skinnedMesh.skeleton) return component

    const reorderMap: Record<string, string> = {
      LeftArm: 'LeftForeArm',
      RightArm: 'RightForeArm',
      LeftUpLeg: 'LeftLeg',
      RightUpLeg: 'RightLeg',
      LeftForeArm: 'LeftHand',
      RightForeArm: 'RightHand',
      LeftLeg: 'LeftFoot',
      RightLeg: 'RightFoot',
    }

    const bonesByName = new Map<string, THREE.Bone>()
    skinnedMesh.skeleton.bones.forEach((b) => bonesByName.set(b.name, b))

    for (const [parentName, firstChildName] of Object.entries(reorderMap)) {
      const parent = bonesByName.get(parentName)
      if (!parent) continue
      const firstChildIdx = parent.children.findIndex((c) => c.name === firstChildName)
      if (firstChildIdx > 0) {
        // Move the target child to index 0
        const [child] = parent.children.splice(firstChildIdx, 1)
        parent.children.unshift(child)
      }
    }

    return component
  },
}

/**
 * Tags meshes with `userData.readWrite = false` for VRChat compliance note.
 * (The actual Read/Write toggle is set inside Unity; this is a marker only.)
 */
export const setMeshReadWriteOff: ComponentFormatter = {
  name: 'setMeshReadWriteOff',
  description: 'Tags meshes with userData.readWrite = false for VRChat compliance.',
  apply(component) {
    component.mesh.userData.readWrite = false
    return component
  },
}

/**
 * Adds an empty Object3D at eye-height (approx Head bone world Y) as the
 * VRChat viewpoint anchor. Only applied once (on the skeleton component).
 */
export const addViewpointMarker: ComponentFormatter = {
  name: 'addViewpointMarker',
  description: 'Adds an empty node at eye-height as VRChat viewpoint anchor.',
  apply(component, context) {
    if (component.id !== 'skeleton') return component

    const skinnedMesh = component.mesh as THREE.SkinnedMesh
    if (!skinnedMesh.isSkinnedMesh || !skinnedMesh.skeleton) return component

    const headBone = skinnedMesh.skeleton.bones.find((b) => b.name === 'Head')
    if (!headBone) return component

    const headWorldPos = new THREE.Vector3()
    headBone.getWorldPosition(headWorldPos)

    // Viewpoint is slightly forward and at eye level (5 cm above head bone)
    const viewpoint = new THREE.Object3D()
    viewpoint.name = 'Viewpoint'
    viewpoint.position.copy(headWorldPos)
    viewpoint.position.y += 0.05
    viewpoint.position.z += 0.05 // slightly forward

    skinnedMesh.parent?.add(viewpoint)

    return component
  },
}

/**
 * Merges non-skinned bit meshes that share the same material into a single
 * static mesh per material group, reducing draw calls.
 * Only modifies static (non-skeleton) components.
 */
export const flattenStaticMeshes: ComponentFormatter = {
  name: 'flattenStaticMeshes',
  description: 'Merges non-skinned bit meshes into one static mesh per material.',
  apply(component) {
    // This formatter is a no-op on individual components — actual merging
    // requires access to all components. For Phase 1 we mark components and
    // let the GLB assembler optionally merge. Full merge logic in Phase 3.
    if (!(component.mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      component.mesh.userData.flattenable = true
    }
    return component
  },
}

/**
 * Trims bones beyond the target bone-budget (for Quest).
 * No-op on non-skeleton components.
 */
export const stripNonEssentialBones: ComponentFormatter = {
  name: 'stripNonEssentialBones',
  description: 'Removes bones beyond the target bone-count budget.',
  apply(component, context) {
    if (component.id !== 'skeleton') return component

    const skinnedMesh = component.mesh as THREE.SkinnedMesh
    if (!skinnedMesh.isSkinnedMesh || !skinnedMesh.skeleton) return component

    const limit = context.target.limits.bones
    const bones = skinnedMesh.skeleton.bones

    if (bones.length <= limit) return component

    // Keep only the most essential bones (Mixamo humanoid + fingers is ~65 bones).
    // For a Quest budget of 150 this is a no-op; add explicit pruning logic if needed.
    context.meta.warnings.push(
      `Bone count (${bones.length}) exceeds Quest limit (${limit}). Manual pruning may be required.`
    )

    return component
  },
}

/**
 * Converts every non-skeleton bit mesh (currently parented to a bone) into a
 * SkinnedMesh with rigid skin weights — all vertices weighted 1.0 to the
 * parent bone.
 *
 * This shares the skeleton from the main SkinnedMesh so the GLB has a single
 * unified skeleton binding. See `lib/skinningGenerator.ts` for the full
 * coordinate-space derivation.
 *
 * Ordering: must run AFTER `enforceFirstChildOrder` (bones must be finalised
 * before boneIndex lookups) and BEFORE `flattenStaticMeshes` / validators.
 */
export const rigidSkinParentedMeshes: ComponentFormatter = {
  name: 'rigidSkinParentedMeshes',
  description:
    'Converts parented bit meshes to SkinnedMeshes with rigid (100% single-bone) skin weights, sharing the main skeleton.',
  apply(component, context) {
    // Pass skeleton component through unchanged
    if (component.id === 'skeleton') return component

    // Locate the skeleton component to get the shared THREE.Skeleton
    const skeletonComp = context.allComponents.find((c) => c.id === 'skeleton')
    if (!skeletonComp) return component

    const sharedSkinnedMesh = skeletonComp.mesh as THREE.SkinnedMesh
    if (!sharedSkinnedMesh.isSkinnedMesh || !sharedSkinnedMesh.skeleton) return component

    const skeleton = sharedSkinnedMesh.skeleton

    // SkinnedMesh already bound to the shared avatar skeleton — nothing to do.
    // (This catches the skeleton carrier itself if it somehow reaches this path.)
    const asSkinned = component.mesh as THREE.SkinnedMesh
    if (asSkinned.isSkinnedMesh && asSkinned.skeleton === skeleton) return component

    // Meshes pre-processed by meshCombiner already have skinIndex/skinWeight embedded.
    // Just wrap in SkinnedMesh and bind — bone assignments are already in the geometry.
    if (component.mesh.userData.hasSkinAttributes) {
      const skinnedMesh = new THREE.SkinnedMesh(
        component.mesh.geometry,
        component.mesh.material
      )
      skinnedMesh.name = component.mesh.name
      skinnedMesh.userData = { ...component.mesh.userData }
      skinnedMesh.bind(skeleton, new THREE.Matrix4())
      context.meta.skinnedMeshCount++
      context.meta.staticMeshCount = Math.max(0, context.meta.staticMeshCount - 1)
      return { ...component, mesh: skinnedMesh }
    }

    // No bone attachment — leave as static mesh
    if (!component.boneName) return component

    // Resolve bone index by name
    const boneIndex = skeleton.bones.findIndex((b) => b.name === component.boneName)
    if (boneIndex === -1) {
      console.warn(
        `[rigidSkinParentedMeshes] Bone "${component.boneName}" not found for component "${component.id}" — left as static mesh.`
      )
      return component
    }

    const skinnedBitMesh = rigidSkinMesh(component.mesh as THREE.Mesh, boneIndex, skeleton)

    context.meta.skinnedMeshCount++
    context.meta.staticMeshCount = Math.max(0, context.meta.staticMeshCount - 1)

    return { ...component, mesh: skinnedBitMesh }
  },
}
