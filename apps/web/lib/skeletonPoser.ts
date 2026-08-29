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
 *   2. Rotate LeftArm −45° and RightArm +45° around the world Z axis,
 *      using the T-pose world orientation as the starting point.
 *      This keeps the rotation purely in the XY plane (no forward tilt),
 *      and is immune to twist-bone or IK-helper children that would
 *      break a shortest-arc geometry-based approach.
 *
 * Restoring the live skeleton:
 *   `applyPose` returns a BoneSnapshot.  Pass it to `restoreSnapshot` after
 *   the GLB ArrayBuffer has been serialised.
 */

import * as THREE from 'three'
import { loadFBXAnimation } from './animationLoader'
import { assetUrl } from './assetUrl'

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
const T_POSE_FBX_PATH = assetUrl('/models/animations/T-Pose.fbx')

// World-Z rotation angles for A-pose upper arms (character faces ±Z, arms horizontal in T-pose).
// LeftArm  T-pose → +X.  R_Z(-45°) * (+X) = (+0.707, -0.707, 0).  Arm swings down in XY plane.
// RightArm T-pose → -X.  R_Z(+45°) * (-X) = (-0.707, -0.707, 0).  Same symmetry, opposite sign.
// Using a fixed axis-angle (not shortest-arc from child position) avoids twist-bone interference.
const A_POSE_ARM_Z_ANGLES: Record<string, number> = {
  LeftArm:  -Math.PI / 4,
  RightArm: +Math.PI / 4,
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
// Internal: world-Z-axis arm rotation for A-pose
// ---------------------------------------------------------------------------

/**
 * Rotate an arm bone around the world Z axis by `zAngle` radians, applied on
 * top of the bone's current world orientation (the T-pose state).
 *
 * Using explicit world-Z rotation (not shortest-arc to a target direction)
 * avoids picking up twist bones or IK helpers as a reference child, which
 * would produce an incorrect "arm rotated forward" result.
 */
function poseArmAroundWorldZ(
  bone: THREE.Object3D,
  zAngle: number,
): void {
  // Update this bone's world matrix chain without touching children yet.
  bone.updateWorldMatrix(true, false)

  const tPoseWorldQuat = new THREE.Quaternion()
  bone.getWorldQuaternion(tPoseWorldQuat)

  // Pre-multiply: rotate around world Z on top of the T-pose orientation.
  // newWorldQuat = R_Z(zAngle) * tPoseWorldQuat
  const zRotation = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 0, 1), zAngle,
  )
  const newWorldQuat = zRotation.multiply(tPoseWorldQuat)

  // Convert new world quaternion to parent-local space.
  const parentWorldQuat = new THREE.Quaternion()
  if (bone.parent) bone.parent.getWorldQuaternion(parentWorldQuat)
  bone.quaternion.copy(parentWorldQuat.clone().invert().multiply(newWorldQuat))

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
 *   2. For A-pose only: rotate LeftArm -45° and RightArm +45° around the
 *      world Z axis, applied on top of the T-pose world orientation so the
 *      arm swings purely within the XY ground plane (no forward tilt).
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

  // --- 2. A-pose: rotate upper arms 45° downward around world Z axis ---------
  if (poseId === 'a-pose') {
    for (const [boneName, zAngle] of Object.entries(A_POSE_ARM_Z_ANGLES)) {
      const bone = boneMap.get(boneName)
      if (!bone) {
        console.warn(`[skeletonPoser] A-pose arm bone "${boneName}" not found.`)
        continue
      }
      // Snapshot if not already snapshotted (may have been caught by T-pose loop)
      if (!snapshot.has(boneName)) {
        snapshot.set(boneName, bone.quaternion.clone())
      }
      poseArmAroundWorldZ(bone, zAngle)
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
