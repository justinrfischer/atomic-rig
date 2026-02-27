/**
 * Skeleton Poser
 *
 * Bakes the live Three.js skeleton into a standard bind pose (T or A) just
 * before GLB export, then restores it afterwards so the live scene is unchanged.
 *
 * T-Pose strategy:
 *   Load the authoritative T-Pose.fbx animation file, sample every bone's
 *   quaternion from the first keyframe, and apply those values directly to
 *   the live skeleton.  This gives a pixel-perfect Mixamo T-pose without any
 *   angular guesswork.
 *
 * A-Pose strategy:
 *   1. Apply the T-Pose as above (full skeleton).
 *   2. Use world-space shortest-arc rotation to angle ONLY the upper-arm bones
 *      45° downward from horizontal.  All other bones remain in T-pose.
 *
 * Restoring the live skeleton:
 *   `applyPose` returns a BoneSnapshot.  Pass it to `restoreSnapshot` after
 *   the GLB ArrayBuffer has been serialised.
 */

import * as THREE from 'three'
import { loadFBXAnimation } from './animationLoader'

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type PoseId = 'a-pose' | 't-pose'

export interface PoseDefinition {
  id: PoseId
  label: string
  /** Short description shown in the UI */
  description: string
  /** Platform recommendation label shown as a badge */
  recommendedBy?: string
}

/** Snapshot of bone quaternions taken before posing, used for restoration. */
export type BoneSnapshot = Map<string, THREE.Quaternion>

// ---------------------------------------------------------------------------
// Pose definitions (metadata only — posing logic lives in applyPose)
// ---------------------------------------------------------------------------

export const T_POSE: PoseDefinition = {
  id: 't-pose',
  label: 'T-Pose',
  description: 'Arms straight out horizontally (90° from body).',
}

/**
 * A-Pose: arms angled 45° downward from the shoulders.
 * VRChat's preferred bind pose — reduces shoulder seam deformation at runtime.
 */
export const A_POSE: PoseDefinition = {
  id: 'a-pose',
  label: 'A-Pose',
  description: 'Arms angled 45° downward from horizontal (VRChat preferred).',
  recommendedBy: 'VRChat',
}

export const POSE_DEFINITIONS: Record<PoseId, PoseDefinition> = {
  'a-pose': A_POSE,
  't-pose': T_POSE,
}

// Path to the authoritative T-Pose FBX animation (inside /public)
const T_POSE_FBX_PATH = '/models/animations/T-Pose.fbx'

// Upper-arm world-space target directions for A-pose (character faces +Z)
// Left arm points toward +X, right arm toward -X; both drop 45° below horizontal.
const A_POSE_ARM_TARGETS: Record<string, THREE.Vector3> = {
  LeftArm:  new THREE.Vector3( 1, -1, 0).normalize(),
  RightArm: new THREE.Vector3(-1, -1, 0).normalize(),
}

// ---------------------------------------------------------------------------
// Internal: sample T-Pose.fbx first-frame quaternions
// ---------------------------------------------------------------------------

/**
 * Load the T-Pose FBX animation and return a map of
 * boneName → quaternion (sampled from the very first keyframe of each track).
 */
async function loadTPoseQuaternions(): Promise<Map<string, THREE.Quaternion>> {
  const boneQuats = new Map<string, THREE.Quaternion>()

  const clip = await loadFBXAnimation(T_POSE_FBX_PATH, 'T-Pose')
  if (!clip) {
    console.warn('[skeletonPoser] T-Pose.fbx could not be loaded — pose will be partial.')
    return boneQuats
  }

  for (const track of clip.tracks) {
    // Track names are "BoneName.quaternion" or "BoneName.position" etc.
    if (!track.name.endsWith('.quaternion')) continue
    const boneName = track.name.slice(0, -'.quaternion'.length)

    // First keyframe: values[0..3] = [x, y, z, w]
    if (track.values.length >= 4) {
      boneQuats.set(
        boneName,
        new THREE.Quaternion(track.values[0], track.values[1], track.values[2], track.values[3]),
      )
    }
  }

  console.log(`[skeletonPoser] Sampled T-Pose.fbx: ${boneQuats.size} bone quaternions extracted.`)
  return boneQuats
}

// ---------------------------------------------------------------------------
// Internal: world-space shortest-arc bone rotation (used for A-pose arms)
// ---------------------------------------------------------------------------

/**
 * Rotate a single bone so that its "pointing direction" (world-space vector
 * toward its first bone-like child) aligns with `targetWorldDir`.
 */
function poseBone(
  bone: THREE.Object3D,
  targetWorldDir: THREE.Vector3,
): void {
  bone.updateWorldMatrix(true, true)

  const firstBoneChild = bone.children.find(
    (c) => c.type === 'Bone' || (c.type === 'Object3D' && c.name.length > 0),
  )
  if (!firstBoneChild) return

  const boneWorldPos = new THREE.Vector3()
  bone.getWorldPosition(boneWorldPos)

  const childWorldPos = new THREE.Vector3()
  firstBoneChild.getWorldPosition(childWorldPos)

  const currentDir = childWorldPos.clone().sub(boneWorldPos)
  if (currentDir.lengthSq() < 1e-10) return
  currentDir.normalize()

  const target = targetWorldDir.clone().normalize()
  if (currentDir.dot(target) > 0.9999) return

  const rotQuat = new THREE.Quaternion().setFromUnitVectors(currentDir, target)

  const currentWorldQuat = new THREE.Quaternion()
  bone.getWorldQuaternion(currentWorldQuat)

  const newWorldQuat = rotQuat.clone().multiply(currentWorldQuat)

  const parentWorldQuat = new THREE.Quaternion()
  if (bone.parent) {
    bone.parent.getWorldQuaternion(parentWorldQuat)
  }
  const parentWorldQuatInv = parentWorldQuat.clone().invert()
  bone.quaternion.copy(parentWorldQuatInv.multiply(newWorldQuat))
  bone.updateMatrixWorld(true)
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Apply one of the standard poses to the live skeleton.
 *
 * Steps:
 *   1. Load T-Pose.fbx and apply every bone's first-frame quaternion directly
 *      (this is used for both T-pose and A-pose as the base).
 *   2. For A-pose only: additionally rotate LeftArm and RightArm 45° downward
 *      from horizontal using a world-space shortest-arc rotation.
 *
 * Returns a snapshot of all modified bone quaternions so the pose can be
 * reversed with `restoreSnapshot` after the GLB has been serialised.
 *
 * @param boneMap   The live bone objects map from `getBoneObjects()`
 * @param poseId    'a-pose' or 't-pose'
 */
export async function applyPose(
  boneMap: Map<string, THREE.Object3D>,
  poseId: PoseId,
): Promise<BoneSnapshot> {
  const snapshot: BoneSnapshot = new Map()

  // --- 1. Load T-Pose.fbx and apply to all bones ---------------------------
  const tPoseQuats = await loadTPoseQuaternions()

  for (const [boneName, quat] of tPoseQuats) {
    const bone = boneMap.get(boneName)
    if (!bone) continue
    snapshot.set(boneName, bone.quaternion.clone())
    bone.quaternion.copy(quat)
    bone.updateMatrixWorld(true)
  }

  console.log(`[skeletonPoser] T-Pose applied to ${snapshot.size} bones from FBX.`)

  // --- 2. A-pose: additionally angle upper arms 45° downward ---------------
  if (poseId === 'a-pose') {
    for (const [boneName, targetDir] of Object.entries(A_POSE_ARM_TARGETS)) {
      const bone = boneMap.get(boneName)
      if (!bone) {
        console.warn(`[skeletonPoser] A-pose arm bone "${boneName}" not found.`)
        continue
      }
      // Snapshot if not already snapshotted (may have been caught by T-pose loop)
      if (!snapshot.has(boneName)) {
        snapshot.set(boneName, bone.quaternion.clone())
      }
      poseBone(bone, targetDir)
    }
    console.log('[skeletonPoser] A-pose arm rotation applied on top of T-Pose.')
  }

  return snapshot
}

/**
 * Restore bone quaternions from a snapshot taken before `applyPose`.
 * Call this after the GLB ArrayBuffer has been serialised.
 *
 * @param boneMap   The live bone objects map from `getBoneObjects()`
 * @param snapshot  Value returned by `applyPose`
 */
export function restoreSnapshot(
  boneMap: Map<string, THREE.Object3D>,
  snapshot: BoneSnapshot,
): void {
  for (const [boneName, quat] of snapshot) {
    const bone = boneMap.get(boneName)
    if (bone) {
      bone.quaternion.copy(quat)
      bone.updateMatrixWorld(true)
    }
  }
}
