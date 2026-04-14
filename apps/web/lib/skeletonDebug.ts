/**
 * Skeleton Debug — Capture, Delta, and Metrics
 *
 * Provides utilities to snapshot bone state at various points in the export
 * pipeline, compare pre-export vs post-export, and produce agent-readable
 * quality metrics.
 */

import * as THREE from 'three'

// ---------------------------------------------------------------------------
// Data structures
// ---------------------------------------------------------------------------

export interface BoneSnapshot {
  boneName: string
  parentName: string | null
  /** World space */
  worldPosition: THREE.Vector3
  worldQuaternion: THREE.Quaternion
  worldScale: THREE.Vector3
  /** Local space (relative to parent) */
  localPosition: THREE.Vector3
  localQuaternion: THREE.Quaternion
  localScale: THREE.Vector3
}

/**
 * Four snapshots captured per export run.
 * Added as an optional field on existing export return types when debugSkeletonCapture: true.
 */
export interface SkeletonDebugCapture {
  format: 'glb' | 'fbx'
  /** Live bones at their current animation frame, captured before applyPose(). */
  preExportPose: BoneSnapshot[]
  /** Static bind pose derived from the live skeleton's boneInverses at load time.
   *  Undefined if no SkinnedMesh was found in the skeleton scene. */
  preExportReference?: BoneSnapshot[]
  /**
   * GLB: cloned bones after armature scale bake + Z-up rotation bake (Y-up, metres).
   * FBX: snapshot from boneWorldMatrices (WITH any residual armature scale).
   *      NOT what is written to TransformLink or BindPose (both are identity in
   *      the bone-local vertex storage paradigm). Useful for scale-difference diagnostics
   *      vs postExportReference (boneWorldMatricesNoScale).
   */
  postExportPose: BoneSnapshot[]
  /**
   * GLB: boneInverses inverted \u2014 the bind pose as stored in the exported GLB's
   *      inverseBindMatrices (Y-up, metres).
   * FBX: snapshot from boneWorldMatricesNoScale \u2014 the canonical rest-pose joint data:
   *      1. Lcl Translation source (\u00d7 100 cm) \u2014 defines the skeleton shape in the FBX file.
   *      2. boneInverseMatrices = inv(this) \u2014 transforms vertices to bone-local space.
   *      The BindPose PoseNode matrices are identity; importers use the Lcl Translation
   *      hierarchy to reconstruct the rest pose.
   */
  postExportReference: BoneSnapshot[]
}

export interface BoneDelta {
  boneName: string
  worldPositionDeltaM: number    // metres
  worldRotationDeltaDeg: number  // degrees (angle between quaternions)
  worldScaleDeltaPct: number     // percent difference
  localPositionDeltaM: number
  localRotationDeltaDeg: number
  localScaleDeltaPct: number
  isHighDrift: boolean           // true if any world-space axis exceeds its threshold
}

export interface SkeletonQualityMetrics {
  format: 'glb' | 'fbx'
  capturedAt: number             // Date.now()
  referenceDrift: BoneDelta[]    // pre-export reference vs post-export reference
  poseDrift: BoneDelta[]         // pre-export pose vs post-export pose
  referencePassRate: number      // 0–100: % of bones within all thresholds
  posePassRate: number
  worstReferenceBone: string     // bone name with highest combined drift
  worstPoseBone: string
  thresholds: {
    positionM: number            // default 0.001 (1mm)
    rotationDeg: number          // default 0.5
    scalePct: number             // default 1.0
  }
}

// ---------------------------------------------------------------------------
// Snapshot capture
// ---------------------------------------------------------------------------

/**
 * Capture a snapshot of the given bone array from their current Three.js state.
 * Works with THREE.Bone, THREE.Object3D, or any object with the same interface.
 */
export function captureBoneSnapshot(bones: THREE.Object3D[]): BoneSnapshot[] {
  return bones.map((bone) => {
    const wPos = new THREE.Vector3()
    const wQuat = new THREE.Quaternion()
    const wScale = new THREE.Vector3()
    bone.matrixWorld.decompose(wPos, wQuat, wScale)

    return {
      boneName: bone.name,
      parentName: bone.parent?.name ?? null,
      worldPosition: wPos,
      worldQuaternion: wQuat,
      worldScale: wScale,
      localPosition: bone.position.clone(),
      localQuaternion: bone.quaternion.clone(),
      localScale: bone.scale.clone(),
    }
  })
}

/**
 * Capture a snapshot from pre-computed world matrices (e.g. boneWorldMatrices
 * in FBX export). Local space is derived by inverting the parent world matrix.
 */
export function captureBoneSnapshotFromMatrices(
  bones: THREE.Object3D[],
  worldMatrices: THREE.Matrix4[]
): BoneSnapshot[] {
  const boneIdxMap = new Map<string, number>(bones.map((b, i) => [b.name, i]))

  return bones.map((bone, i) => {
    const worldMat = worldMatrices[i]
    const wPos = new THREE.Vector3()
    const wQuat = new THREE.Quaternion()
    const wScale = new THREE.Vector3()
    worldMat.decompose(wPos, wQuat, wScale)

    const parentName = bone.parent?.name ?? null
    let lPos = wPos.clone()
    let lQuat = wQuat.clone()
    let lScale = wScale.clone()

    if (parentName !== null) {
      const parentIdx = boneIdxMap.get(parentName)
      if (parentIdx !== undefined) {
        // Compute local by premultiplying with the parent-world inverse
        const parentWorldInv = new THREE.Matrix4().copy(worldMatrices[parentIdx]).invert()
        const localMat = new THREE.Matrix4().copy(parentWorldInv).multiply(worldMat)
        localMat.decompose(lPos, lQuat, lScale)
      }
    }

    return {
      boneName: bone.name,
      parentName,
      worldPosition: wPos,
      worldQuaternion: wQuat,
      worldScale: wScale,
      localPosition: lPos,
      localQuaternion: lQuat,
      localScale: lScale,
    }
  })
}

/**
 * Capture a snapshot from the boneInverses array used in a THREE.Skeleton.
 * Each boneInverse is inverted to recover the world bind-pose matrix.
 */
export function captureBoneSnapshotFromInverses(
  bones: THREE.Object3D[],
  boneInverses: THREE.Matrix4[]
): BoneSnapshot[] {
  const worldMats = boneInverses.map((inv) => new THREE.Matrix4().copy(inv).invert())
  return captureBoneSnapshotFromMatrices(bones, worldMats)
}

// ---------------------------------------------------------------------------
// Delta computation
// ---------------------------------------------------------------------------

function quatAngleDeg(a: THREE.Quaternion, b: THREE.Quaternion): number {
  // Angle between two orientations in degrees (0–180)
  const dot = Math.min(1, Math.abs(a.dot(b)))
  return (2 * Math.acos(dot) * 180) / Math.PI
}

function scaleDeltaPct(a: THREE.Vector3, b: THREE.Vector3): number {
  const magA = a.length()
  const magB = b.length()
  if (magA === 0 && magB === 0) return 0
  if (magA === 0) return 100
  return Math.abs((magB - magA) / magA) * 100
}

/**
 * Compute per-bone deltas between two snapshots (before vs after).
 * Bones present in `before` but missing from `after` get zero drift.
 */
export function computeSkeletonDeltas(
  before: BoneSnapshot[],
  after: BoneSnapshot[],
  thresholds: { positionM: number; rotationDeg: number; scalePct: number }
): BoneDelta[] {
  const afterMap = new Map(after.map((s) => [s.boneName, s]))

  return before.map((b) => {
    const a = afterMap.get(b.boneName)
    if (!a) {
      return {
        boneName: b.boneName,
        worldPositionDeltaM: 0,
        worldRotationDeltaDeg: 0,
        worldScaleDeltaPct: 0,
        localPositionDeltaM: 0,
        localRotationDeltaDeg: 0,
        localScaleDeltaPct: 0,
        isHighDrift: false,
      }
    }

    const wPosDelta = b.worldPosition.distanceTo(a.worldPosition)
    const wRotDelta = quatAngleDeg(b.worldQuaternion, a.worldQuaternion)
    const wScaleDelta = scaleDeltaPct(b.worldScale, a.worldScale)
    const lPosDelta = b.localPosition.distanceTo(a.localPosition)
    const lRotDelta = quatAngleDeg(b.localQuaternion, a.localQuaternion)
    const lScaleDelta = scaleDeltaPct(b.localScale, a.localScale)

    const isHighDrift =
      wPosDelta > thresholds.positionM ||
      wRotDelta > thresholds.rotationDeg ||
      wScaleDelta > thresholds.scalePct

    return {
      boneName: b.boneName,
      worldPositionDeltaM: wPosDelta,
      worldRotationDeltaDeg: wRotDelta,
      worldScaleDeltaPct: wScaleDelta,
      localPositionDeltaM: lPosDelta,
      localRotationDeltaDeg: lRotDelta,
      localScaleDeltaPct: lScaleDelta,
      isHighDrift,
    }
  })
}

// ---------------------------------------------------------------------------
// Quality metrics
// ---------------------------------------------------------------------------

const DEFAULT_THRESHOLDS = { positionM: 0.001, rotationDeg: 0.5, scalePct: 1.0 }

/**
 * Compute the full SkeletonQualityMetrics from a SkeletonDebugCapture.
 * Written to window.__atomicRigSkeletonMetrics and console after each analysis run.
 */
export function computeSkeletonQualityMetrics(
  capture: SkeletonDebugCapture,
  thresholds = DEFAULT_THRESHOLDS
): SkeletonQualityMetrics {
  const referenceDrift = capture.preExportReference
    ? computeSkeletonDeltas(capture.preExportReference, capture.postExportReference, thresholds)
    : []
  const poseDrift = computeSkeletonDeltas(
    capture.preExportPose,
    capture.postExportPose,
    thresholds
  )

  const refPassCount = referenceDrift.filter((d) => !d.isHighDrift).length
  const posePassCount = poseDrift.filter((d) => !d.isHighDrift).length

  // Combined score: position error dominates, rotation secondary
  const score = (d: BoneDelta) => d.worldPositionDeltaM * 1000 + d.worldRotationDeltaDeg

  const zeroDelta: BoneDelta = {
    boneName: '',
    worldPositionDeltaM: 0,
    worldRotationDeltaDeg: 0,
    worldScaleDeltaPct: 0,
    localPositionDeltaM: 0,
    localRotationDeltaDeg: 0,
    localScaleDeltaPct: 0,
    isHighDrift: false,
  }
  const worstRef = referenceDrift.reduce(
    (w, d) => (score(d) > score(w) ? d : w),
    referenceDrift[0] ?? zeroDelta
  )
  const worstPose = poseDrift.reduce(
    (w, d) => (score(d) > score(w) ? d : w),
    poseDrift[0] ?? zeroDelta
  )

  return {
    format: capture.format,
    capturedAt: Date.now(),
    referenceDrift,
    poseDrift,
    referencePassRate:
      referenceDrift.length > 0 ? (refPassCount / referenceDrift.length) * 100 : 100,
    posePassRate:
      poseDrift.length > 0 ? (posePassCount / poseDrift.length) * 100 : 100,
    worstReferenceBone: worstRef.boneName,
    worstPoseBone: worstPose.boneName,
    thresholds,
  }
}
