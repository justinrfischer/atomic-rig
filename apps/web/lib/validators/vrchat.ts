/**
 * VRChat Validation Rules
 *
 * Validates the assembled scene against VRChat PC/Quest requirements before
 * GLB export. Returns errors (blocking) and warnings (non-blocking) so the
 * ExportGLBModal can present actionable feedback.
 */

import type { ExportComponent, FormatterMeta } from '../exportFormatter'
import type { SkeletonData } from '../skeletonLoader'
import type { ExportLimits } from '../exportTargets/index'
import * as THREE from 'three'

// ---------------------------------------------------------------------------
// Types (exported so callers can type ValidationResult directly)
// ---------------------------------------------------------------------------

export interface ValidationIssue {
  rule: string
  message: string
  severity: 'error' | 'warning'
}

export interface ValidationResult {
  valid: boolean
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function err(rule: string, message: string): ValidationIssue {
  return { rule, message, severity: 'error' }
}

function warn(rule: string, message: string): ValidationIssue {
  return { rule, message, severity: 'warning' }
}

/**
 * Find the THREE.Bone with the given name inside a SkinnedMesh skeleton,
 * or null if not present.
 */
function findBone(
  skinnedMesh: THREE.SkinnedMesh,
  name: string
): THREE.Bone | null {
  return skinnedMesh.skeleton.bones.find((b) => b.name === name) ?? null
}

/**
 * Check whether ancestor is an ancestor of descendant in the bone hierarchy.
 */
function isAncestor(ancestor: THREE.Bone, descendant: THREE.Bone): boolean {
  let current: THREE.Object3D | null = descendant.parent
  while (current) {
    if (current === ancestor) return true
    current = current.parent
  }
  return false
}

// ---------------------------------------------------------------------------
// Validator
// ---------------------------------------------------------------------------

export function vrchatValidator(
  components: ExportComponent[],
  skeletonData: SkeletonData,
  limits: ExportLimits,
  meta: FormatterMeta
): ValidationResult {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  // Find the skinned mesh (skeleton component)
  const skeletonComp = components.find((c) => c.id === 'skeleton')
  const skinnedMesh = skeletonComp?.mesh as THREE.SkinnedMesh | undefined

  if (!skinnedMesh || !skinnedMesh.isSkinnedMesh || !skinnedMesh.skeleton) {
    errors.push(
      err('skeleton-present', 'No SkinnedMesh found in export. A rigged skeleton is required for VRChat.')
    )
    return { valid: false, errors, warnings }
  }

  // -------------------------------------------------------------------------
  // Required humanoid bones
  // -------------------------------------------------------------------------
  const required = [
    'Hips',
    'Spine',
    'Head',
    'LeftHand',
    'RightHand',
    'LeftFoot',
    'RightFoot',
  ] as const

  const boneMap = new Map<string, THREE.Bone>()
  skinnedMesh.skeleton.bones.forEach((b) => boneMap.set(b.name, b))

  for (const boneName of required) {
    if (!boneMap.has(boneName)) {
      errors.push(
        err(`bone-required-${boneName}`, `Required humanoid bone "${boneName}" is missing from the skeleton.`)
      )
    }
  }

  // VRChat additionally requires Chest (Spine1 mapped as Chest in Unity humanoid)
  const chestCandidates = ['Spine1', 'Spine2', 'Chest']
  const chestBone = chestCandidates.map((n) => boneMap.get(n)).find(Boolean) ?? null
  if (!chestBone) {
    errors.push(
      err('bone-required-Chest', 'No Chest/Spine1/Spine2 bone found. VRChat IK requires a Chest bone.')
    )
  }

  // -------------------------------------------------------------------------
  // Neck — direct child of Chest (Spine2)
  // -------------------------------------------------------------------------
  const neckBone = boneMap.get('Neck')
  if (!neckBone) {
    errors.push(err('bone-required-Neck', 'Required bone "Neck" is missing.'))
  } else if (chestBone && neckBone.parent?.name !== chestBone.name) {
    errors.push(
      err(
        'neck-parent',
        `Neck must be a direct child of Chest (${chestBone.name}). Current parent: "${neckBone.parent?.name ?? 'none'}".`
      )
    )
  }

  // -------------------------------------------------------------------------
  // Shoulders — direct children of Chest
  // -------------------------------------------------------------------------
  for (const shoulder of ['LeftShoulder', 'RightShoulder'] as const) {
    const b = boneMap.get(shoulder)
    if (!b) {
      errors.push(err(`bone-required-${shoulder}`, `Required bone "${shoulder}" is missing.`))
    } else if (chestBone && b.parent?.name !== chestBone.name) {
      errors.push(
        err(
          `${shoulder}-parent`,
          `${shoulder} must be a direct child of Chest (${chestBone.name}). Current parent: "${b.parent?.name ?? 'none'}".`
        )
      )
    }
  }

  // -------------------------------------------------------------------------
  // Hips is ancestor of all humanoid bones
  // -------------------------------------------------------------------------
  const hipsBone = boneMap.get('Hips')
  if (hipsBone) {
    const descendantCheck = [
      'Spine', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot',
      'LeftUpLeg', 'RightUpLeg',
    ]
    for (const name of descendantCheck) {
      const b = boneMap.get(name)
      if (b && !isAncestor(hipsBone, b)) {
        errors.push(
          err(
            'hips-ancestry',
            `Hips must be an ancestor of "${name}". The IK chain is broken — check for split hierarchies.`
          )
        )
      }
    }
  }

  // -------------------------------------------------------------------------
  // LowerArm / LowerLeg first child (warnings only)
  // -------------------------------------------------------------------------
  const firstChildChecks: Array<[string, string]> = [
    ['LeftArm', 'LeftForeArm'],
    ['RightArm', 'RightForeArm'],
    ['LeftUpLeg', 'LeftLeg'],
    ['RightUpLeg', 'RightLeg'],
    ['LeftForeArm', 'LeftHand'],
    ['RightForeArm', 'RightHand'],
  ]
  for (const [parentName, firstChildName] of firstChildChecks) {
    const parent = boneMap.get(parentName)
    if (!parent) continue
    const boneChildren = parent.children.filter(
      (c): c is THREE.Bone => c instanceof THREE.Bone || c.type === 'Bone'
    )
    if (boneChildren.length > 0 && boneChildren[0].name !== firstChildName) {
      warnings.push(
        warn(
          `first-child-${parentName}`,
          `"${firstChildName}" should be the first child of "${parentName}" for best IK quality. Current first child: "${boneChildren[0].name}".`
        )
      )
    }
  }

  // -------------------------------------------------------------------------
  // Performance limits
  // -------------------------------------------------------------------------
  const totalBones = skinnedMesh.skeleton.bones.length
  if (totalBones > limits.bones) {
    warnings.push(
      warn(
        'bone-count',
        `Bone count (${totalBones}) exceeds limits.bones (${limits.bones}). Performance rank may be affected.`
      )
    )
  }

  if (meta.estimatedTriangles > limits.triangles) {
    warnings.push(
      warn(
        'triangle-count',
        `Estimated triangle count (${meta.estimatedTriangles.toLocaleString()}) exceeds limit (${limits.triangles.toLocaleString()}). Performance rank may be affected.`
      )
    )
  }

  if (meta.skinnedMeshCount > limits.skinnedMeshes) {
    warnings.push(
      warn(
        'skinned-mesh-count',
        `Skinned mesh count (${meta.skinnedMeshCount}) exceeds limit (${limits.skinnedMeshes}).`
      )
    )
  }

  if (meta.materialCount > limits.materials) {
    warnings.push(
      warn(
        'material-count',
        `Material count (${meta.materialCount}) exceeds limit (${limits.materials}).`
      )
    )
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

// ---------------------------------------------------------------------------
// Parented variant — validates bone hierarchy from SkeletonData, not from
// a SkinnedMesh skeleton.  Does NOT check skinned-mesh counts because the
// parented export intentionally keeps bit meshes as static renderers.
// ---------------------------------------------------------------------------

export function vrchatParentedValidator(
  _components: ExportComponent[],
  skeletonData: SkeletonData,
  limits: ExportLimits,
  meta: FormatterMeta
): ValidationResult {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  const bones = skeletonData.bones
  const boneNames = new Set(skeletonData.boneNames)

  // -------------------------------------------------------------------------
  // Required humanoid bones
  // -------------------------------------------------------------------------
  const required = ['Hips', 'Spine', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot']
  for (const name of required) {
    if (!boneNames.has(name)) {
      errors.push(err(`bone-required-${name}`, `Required humanoid bone "${name}" is missing from the skeleton.`))
    }
  }

  const chestName = ['Spine1', 'Spine2', 'Chest'].find((n) => boneNames.has(n)) ?? null
  if (!chestName) {
    errors.push(err('bone-required-Chest', 'No Chest/Spine1/Spine2 bone found. VRChat IK requires a Chest bone.'))
  }

  if (!boneNames.has('Neck')) {
    errors.push(err('bone-required-Neck', 'Required bone "Neck" is missing.'))
  } else if (chestName && bones['Neck']?.parent !== chestName) {
    errors.push(
      err(
        'neck-parent',
        `Neck must be a direct child of Chest (${chestName}). Current parent: "${bones['Neck']?.parent ?? 'none'}".`
      )
    )
  }

  for (const shoulder of ['LeftShoulder', 'RightShoulder'] as const) {
    if (!boneNames.has(shoulder)) {
      errors.push(err(`bone-required-${shoulder}`, `Required bone "${shoulder}" is missing.`))
    } else if (chestName && bones[shoulder]?.parent !== chestName) {
      errors.push(
        err(
          `${shoulder}-parent`,
          `${shoulder} must be a direct child of Chest (${chestName}). Current parent: "${bones[shoulder]?.parent ?? 'none'}".`
        )
      )
    }
  }

  // -------------------------------------------------------------------------
  // Hips ancestry — check via SkeletonData parent chains
  // -------------------------------------------------------------------------
  function isAncestorByData(ancestorName: string, descendantName: string): boolean {
    let current: string | null = bones[descendantName]?.parent ?? null
    while (current) {
      if (current === ancestorName) return true
      current = bones[current]?.parent ?? null
    }
    return false
  }

  if (boneNames.has('Hips')) {
    const descendantCheck = ['Spine', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot', 'LeftUpLeg', 'RightUpLeg']
    for (const name of descendantCheck) {
      if (boneNames.has(name) && !isAncestorByData('Hips', name)) {
        errors.push(err('hips-ancestry', `Hips must be an ancestor of "${name}". The IK chain is broken.`))
      }
    }
  }

  // -------------------------------------------------------------------------
  // Performance limits (no skinned-mesh-count check — parented is test scenario)
  // -------------------------------------------------------------------------
  const totalBones = skeletonData.boneNames.length
  if (totalBones > limits.bones) {
    warnings.push(warn('bone-count', `Bone count (${totalBones}) exceeds limit (${limits.bones}).`))
  }

  if (meta.estimatedTriangles > limits.triangles) {
    warnings.push(
      warn(
        'triangle-count',
        `Estimated triangle count (${meta.estimatedTriangles.toLocaleString()}) exceeds limit (${limits.triangles.toLocaleString()}).`
      )
    )
  }

  if (meta.materialCount > limits.materials) {
    warnings.push(warn('material-count', `Material count (${meta.materialCount}) exceeds limit (${limits.materials}).`))
  }

  return { valid: errors.length === 0, errors, warnings }
}
