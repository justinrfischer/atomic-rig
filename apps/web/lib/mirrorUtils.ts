/**
 * Mirror Utilities - Shared mirror math for bits and collections
 * 
 * Extracted from avatarStore.ts so both individual bit mirroring
 * and collection mirroring can use the same logic.
 */

import * as THREE from 'three'
import { getBone } from './skeleton'
import type { SkeletonBone } from './skeletonLoader'
import type { Transform } from './avatarSchema'

export type MirrorDirection = 'leftToRight' | 'rightToLeft'

/**
 * Swap Left/Right in bone names for mirroring
 * 
 * Examples:
 *   swapBoneName('LeftHand', 'leftToRight') → 'RightHand'
 *   swapBoneName('RightHandIndex3', 'rightToLeft') → 'LeftHandIndex3'
 *   swapBoneName('Hips', 'leftToRight') → 'Hips' (center bone unchanged)
 */
export function swapBoneName(boneName: string, direction: MirrorDirection): string {
  if (direction === 'leftToRight') {
    if (boneName.startsWith('Left')) {
      return boneName.replace('Left', 'Right')
    }
  } else {
    if (boneName.startsWith('Right')) {
      return boneName.replace('Right', 'Left')
    }
  }
  return boneName
}

/**
 * Check if a bone name is a Left-side bone
 */
export function isLeftBone(boneName: string): boolean {
  return boneName.startsWith('Left')
}

/**
 * Check if a bone name is a Right-side bone
 */
export function isRightBone(boneName: string): boolean {
  return boneName.startsWith('Right')
}

/**
 * Check if a bone is a center bone (neither Left nor Right)
 */
export function isCenterBone(boneName: string): boolean {
  return !isLeftBone(boneName) && !isRightBone(boneName)
}

/**
 * Mirror a transform from one bone to its mirrored counterpart.
 * 
 * Uses quaternion math for proper world-space mirroring:
 * 1. Gets bone world quaternions for source and target
 * 2. Converts local rotation to world space via source bone
 * 3. Mirrors across YZ plane (negate X)
 * 4. Converts back to target bone local space
 * 
 * Falls back to simple Y-axis negate if bones aren't loaded.
 */
export function mirrorTransform(
  transform: Transform,
  sourceBoneName: string,
  targetBoneName: string
): Transform {
  const sourceBone = getBone(sourceBoneName)
  const targetBone = getBone(targetBoneName)

  let mirroredRotation: [number, number, number] = [
    transform.rotation[0],
    -transform.rotation[1],
    transform.rotation[2]
  ]

  if (sourceBone && targetBone) {
    // Create quaternion for local bit rotation
    const localQuat = new THREE.Quaternion()
    localQuat.setFromEuler(new THREE.Euler(
      transform.rotation[0],
      transform.rotation[1],
      transform.rotation[2],
      'XYZ'
    ))

    // Get bone quaternions (already in world space)
    const sourceBoneQuat = new THREE.Quaternion(
      sourceBone.quaternion.x,
      sourceBone.quaternion.y,
      sourceBone.quaternion.z,
      sourceBone.quaternion.w
    )

    const targetBoneQuat = new THREE.Quaternion(
      targetBone.quaternion.x,
      targetBone.quaternion.y,
      targetBone.quaternion.z,
      targetBone.quaternion.w
    )

    // World rotation = SourceBone * LocalBit
    const sourceBoneMat = new THREE.Matrix4().makeRotationFromQuaternion(sourceBoneQuat)
    const localBitMat = new THREE.Matrix4().makeRotationFromQuaternion(localQuat)
    const worldMat = new THREE.Matrix4().multiplyMatrices(sourceBoneMat, localBitMat)

    // Mirror across YZ plane: R_mirrored = Mirror * R * Mirror
    const mirrorMat = new THREE.Matrix4().makeScale(-1, 1, 1)
    const mirroredWorldMat = new THREE.Matrix4()
      .multiplyMatrices(mirrorMat, worldMat)
      .multiply(mirrorMat)

    // Convert mirrored world rotation to target bone local space
    // LocalMirrored = TargetBone^-1 * MirroredWorld
    const targetBoneMat = new THREE.Matrix4().makeRotationFromQuaternion(targetBoneQuat)
    const targetBoneMatInv = new THREE.Matrix4().copy(targetBoneMat).invert()
    const localMirroredMat = new THREE.Matrix4()
      .multiplyMatrices(targetBoneMatInv, mirroredWorldMat)

    // Extract local rotation
    const localMirroredQuat = new THREE.Quaternion().setFromRotationMatrix(localMirroredMat)
    const euler = new THREE.Euler().setFromQuaternion(localMirroredQuat, 'XYZ')
    mirroredRotation = [euler.x, euler.y, euler.z]
  }

  return {
    position: [-transform.position[0], transform.position[1], transform.position[2]],
    rotation: mirroredRotation,
    scale: [transform.scale[0], transform.scale[1], transform.scale[2]]
  }
}

/**
 * Mirror a BitInstanceSchema-compatible object (works with both runtime BitInstance and schema format)
 * 
 * Returns a new object with mirrored jointId, position, and rotation.
 * The `id`/`instanceId` is NOT changed — caller must assign a new ID if duplicating.
 */
export function mirrorBitData<T extends { jointId: string; transform: Transform }>(
  bit: T,
  direction: MirrorDirection
): T {
  const targetBone = swapBoneName(bit.jointId, direction)
  const mirroredTransform = mirrorTransform(bit.transform, bit.jointId, targetBone)

  return {
    ...bit,
    jointId: targetBone,
    transform: mirroredTransform
  }
}

/**
 * Find the common ancestor bone of a set of bone names.
 * 
 * Used to determine the `rootBone` for a collection.
 * Example: bones ['LeftHandIndex1', 'LeftHandThumb2', 'LeftHand'] → 'LeftHand'
 * Example: bones ['LeftArm', 'LeftHand'] → 'LeftArm'
 * Example: bones ['Head', 'LeftHand'] → 'Spine' (or wherever they converge)
 */
export function findCommonAncestor(boneNames: string[]): string | null {
  if (boneNames.length === 0) return null
  if (boneNames.length === 1) return boneNames[0]

  // Build ancestor chains for each bone
  const getAncestorChain = (boneName: string): string[] => {
    const chain: string[] = [boneName]
    let current = getBone(boneName)
    while (current?.parent) {
      chain.unshift(current.parent)
      current = getBone(current.parent)
    }
    return chain
  }

  const chains = boneNames.map(getAncestorChain)
  
  // Find the deepest common ancestor
  let commonAncestor: string | null = null
  const minLen = Math.min(...chains.map(c => c.length))

  for (let i = 0; i < minLen; i++) {
    const bone = chains[0][i]
    if (chains.every(chain => chain[i] === bone)) {
      commonAncestor = bone
    } else {
      break
    }
  }

  return commonAncestor
}

/**
 * Get all descendant bone names for a given bone (inclusive).
 * 
 * Used for subtree selection: e.g., 'LeftHand' returns LeftHand + all 20 finger bones.
 */
export function getBoneSubtree(rootBoneName: string): string[] {
  const result: string[] = []

  const collect = (boneName: string) => {
    result.push(boneName)
    const bone = getBone(boneName)
    if (bone?.children) {
      bone.children.forEach(collect)
    }
  }

  collect(rootBoneName)
  return result
}
