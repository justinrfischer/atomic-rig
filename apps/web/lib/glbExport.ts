/**
 * GLB Export — Core Runner
 *
 * Assembles the live Three.js scene (skeleton + placed bits) into an export
 * scene, runs the formatter pipeline, validates, then serializes to a .glb
 * ArrayBuffer and triggers a browser download.
 *
 * Scene access strategy:
 * - Skeleton mesh: stored by Skeleton.tsx via `setSkeletonGLTFScene()` below
 * - Bit meshes: traversed from the THREE.js scene using userData.instanceId
 * - Bone objects: retrieved from `getBoneObject()` in skeleton.ts
 */

import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { exportAvatarFBX, extractMaterialTextures } from './fbxExporter'
import { exportAvatarUSD } from './usdaExporter'
import type { BitInstance } from './avatarStore'
import { getBoneObject, getBoneObjects, getActiveSkeleton } from './skeleton'
import { applyFormatters, type ExportComponent, type FormatterContext, type FormatterMeta } from './exportFormatter'
import { getExportTarget } from './exportTargets/index'
import type { ValidationIssue } from './validators/vrchat'
import { applyPose, restoreSnapshot, type PoseId, type BoneSnapshot as PoseBoneSnapshot } from './skeletonPoser'
import {
  captureBoneSnapshot,
  captureBoneSnapshotFromInverses,
  type SkeletonDebugCapture,
} from './skeletonDebug'
import { mergeProcessingOptions, type ExportProcessingOptions } from './exportProcessingOptions'
import { applySkeletonPatches } from './skeletonPatcher'
import { meshCombiner } from './formatters/meshCombiner'
import { decimateMeshes, initMeshopt } from './formatters/meshDecimator'
import { buildTextureAtlas } from './formatters/textureAtlas'
import { textureDownscaler } from './formatters/textureDownscaler'

// ---------------------------------------------------------------------------
// Skeleton scene registry — set by Skeleton.tsx after GLTF loads
// ---------------------------------------------------------------------------

let _skeletonGLTFScene: THREE.Object3D | null = null

export function setSkeletonGLTFScene(scene: THREE.Object3D | null) {
  _skeletonGLTFScene = scene
}

export function getSkeletonGLTFScene(): THREE.Object3D | null {
  return _skeletonGLTFScene
}

/**
 * Set by Skeleton.tsx immediately before it resets the Armature rotation.
 *
 * The Mixamo skeleton GLB stores the Armature node with a +90°X rotation that
 * converts from Blender Z-up to Three.js Y-up.  Skeleton.tsx resets that
 * rotation to identity so that Mixamo animations (which assume a Y-up skeleton)
 * work correctly at runtime.  However, this leaves root bone LOCAL positions and
 * rotations still in Z-up Blender space, so the FBX export's BindPose comes out
 * wrong — positions near origin ("starburst") and wrong bone orientations
 * causing mesh explosion in Unity Humanoid rig mode.
 *
 * Storing the original quaternion here lets the export bake step:
 *   1. Re-apply it to direct-child bone POSITIONS (Z-up → Y-up in metres)
 *   2. Pre-multiply it into direct-child bone QUATERNIONS (so LclRotation and
 *      BindPose rotation are both identity for the root bone in T-pose)
 *
 * Cache-safety: useLoader (R3F) caches the GLB.  On first mount Skeleton.tsx
 * stores the original +90°X quat, then resets the Armature to identity.  On
 * subsequent mounts the cached GLB already has identity rotation — calling this
 * setter with an identity quat would corrupt the stored value.  We therefore
 * silently ignore null and identity quaternions; the original value from the
 * first mount is preserved across remounts.
 */
let _armatureOriginalQuat: THREE.Quaternion | null = null

export function setSkeletonArmatureOriginalQuat(q: THREE.Quaternion | null) {
  if (q === null) return  // Don't clear on unmount — value stays valid for next mount's export
  // Ignore identity quaternions (cached GLB already had its rotation reset)
  const isIdentity = Math.abs(q.w - 1) < 0.001
  if (!isIdentity) {
    _armatureOriginalQuat = q
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Remove all helper/utility geometry from a cloned scene before export.
 *
 * Looks for Three.js objects tagged with any of:
 *   userData.isBoneHelper       — bone-to-bone tube cylinders (BoneConnection)
 *   userData.isBoneHandle       — joint placement spheres (BoneVisualizer)
 *   userData.isSelectionOutline — selection highlight meshes (BitModel)
 *
 * Must operate on a *clone*, not the live scene.
 */
function stripHelperGeometry(root: THREE.Object3D): void {
  const toRemove: THREE.Object3D[] = []
  root.traverse((obj) => {
    if (
      obj.userData.isBoneHelper ||
      obj.userData.isBoneHandle ||
      obj.userData.isSelectionOutline
    ) {
      toRemove.push(obj)
    }
  })
  for (const obj of toRemove) {
    obj.removeFromParent()
  }
}

/**
 * Remove bit groups (tagged with userData.instanceId) from a cloned skeleton
 * scene.  Bit geometry must NOT come through the skeleton clone — it must come
 * exclusively from the formatter pipeline so that combining / decimation / atlas
 * settings are actually applied.
 */
function stripBitGroups(root: THREE.Object3D): void {
  const toRemove: THREE.Object3D[] = []
  root.traverse((obj) => {
    if (obj.userData?.instanceId) {
      toRemove.push(obj)
    }
  })
  for (const obj of toRemove) {
    obj.removeFromParent()
  }
}

export interface GLBExportOptions {
  /** Export target ID — e.g. 'vrchat-pc'. Looked up from EXPORT_TARGETS registry. */
  targetId: string
  avatarName: string
  /**
   * Bind pose to bake into the GLB.  If omitted the skeleton is exported in
   * whatever pose it is currently in.  VRChat requires A-pose or T-pose;
   * use the export target's `recommendedPose` field to pick the right default.
   */
  poseId?: PoseId
  /**
   * When true, runs the formatter pipeline step-by-step and returns a preview
   * scene for each named stage (meshCombiner, decimation, atlas, rigidSkin).
   * Useful for the Export Quality Debug panel to visualise intermediate stages.
   */
  captureSteps?: boolean
  /**
   * User-specified processing overrides. Merged with target.defaultProcessing
   * before the pipeline runs. Omit to use the target's preset defaults.
   */
  processing?: Partial<ExportProcessingOptions>
  /**
   * Output file format. Defaults to 'glb'.
   * 'fbx' produces a binary FBX 7.4 file for Unity/VRChat workflows.
   * 'usdz' produces a USD Zip archive for AR workflows.
   */
  format?: 'glb' | 'fbx' | 'usdz'
  /**
   * When true, captures four skeleton snapshots (pre/post × pose/reference)
   * and attaches them to the result as skeletonDebug.
   */
  debugSkeletonCapture?: boolean
  /**
   * When true, suppresses the "no geometry" guard in the FBX exporter.
   * Use for skeleton-only exports (e.g. the skeleton download guide).
   */
  allowSkeletonOnly?: boolean
}

export interface GLBExportResult {
  success: boolean
  /** Blocking issues — download is prevented until all are resolved */
  errors: ValidationIssue[]
  /** Non-blocking notes (performance warnings, etc.) */
  warnings: ValidationIssue[]
  blob?: Blob
  /** Suggested download filename including extension (e.g. "my_avatar.fbx"). */
  filename?: string
  /** Pipeline step preview scenes. Only populated when options.captureSteps is true. */
  steps?: PipelineStepResult[]
  /** Skeleton debug capture. Only populated when options.debugSkeletonCapture is true. */
  skeletonDebug?: SkeletonDebugCapture
}

/**
 * A single stage in the formatter pipeline, captured as a directly-renderable
 * Three.js scene (no GLTF round-trip).  Returned by exportAvatar when
 * options.captureSteps is true.
 */
export interface PipelineStepResult {
  /** Human-readable label for the step selector UI */
  label: string
  /** Formatter name key (e.g. 'raw', 'meshCombiner', 'decimateMeshes') */
  formatterName: string
  /** Directly renderable Three.js scene — bit meshes at correct world positions */
  scene: THREE.Group
  /** Triangle count at this stage */
  triCount: number
  /** Mesh count at this stage (excluding skeleton carrier) */
  meshCount: number
  /** Unique material count at this stage */
  materialCount: number
  /** Number of SkinnedMesh objects at this stage */
  skinnedMeshCount: number
  /** Per-mesh detail — mirrors MeshStat in ExportQualityDebug.tsx */
  meshStats: Array<{
    name: string
    triangles: number
    vertices: number
    textureDim: string
    materialName: string
  }>
}

// ---------------------------------------------------------------------------
// Pipeline step capture helpers
// ---------------------------------------------------------------------------

/** Formatter names at which to capture a snapshot for the step preview */
const STEP_CAPTURE_POINTS = new Set([
  'meshCombiner',
  'decimateMeshes',
  'buildTextureAtlas',
  'textureDownscaler',
  'rigidSkinParentedMeshes',
])

const STEP_LABELS: Record<string, string> = {
  raw: 'Raw (scene)',
  meshCombiner: 'Mesh Combiner',
  decimateMeshes: 'Decimation',
  buildTextureAtlas: 'Texture Atlas',
  textureDownscaler: 'Texture Downscale',
  rigidSkinParentedMeshes: 'Rigid Skinning',
}

/**
 * Build a directly-renderable Three.js preview scene for one pipeline snapshot.
 *
 * Clones the skeleton, builds a name→bone map from the clone, then rebinds
 * every SkinnedMesh to a new THREE.Skeleton referencing the cloned bones so
 * that the preview deforms correctly.  Static meshes have their world-space
 * transforms baked as before.
 *
 * Also computes full mesh/material/skinning stats by traversing the assembled
 * root, which are carried in the returned PipelineStepResult.
 */
function assembleStepPreviewScene(
  label: string,
  formatterName: string,
  components: ExportComponent[],
  skeletonRef: THREE.Object3D
): PipelineStepResult {
  const root = new THREE.Group()
  root.name = `step_${formatterName}`

  // Clone the skeleton so each step preview has independent bone objects.
  //
  // Important: do NOT add skeletonCloneForStep to root.  The skeleton GLTF
  // scene (skeletonRef) includes the visible character SkinnedMesh body.  If
  // it is in root, captureSceneSnapshot() fits the camera to a bounding box
  // that includes the body mesh, while the live snapshot (collectLiveScene)
  // has no body mesh — different bounding boxes → different camera positions →
  // avatar at different pixel coords → 0% similarity in every step comparison.
  //
  // Bone matrixWorld values are set by the explicit updateMatrixWorld() call
  // below and read by skeleton.update() inside the renderer.  Three.js reads
  // bone.matrixWorld directly; the bones do not need to be in the scene graph.
  const skeletonCloneForStep = skeletonRef.clone(true)
  skeletonCloneForStep.updateMatrixWorld(true)

  // Build a name → cloned bone map so we can rebind SkinnedMeshes.
  const clonedBoneMap = new Map<string, THREE.Bone>()
  skeletonCloneForStep.traverse((obj) => {
    if ((obj as THREE.Bone).isBone || obj.type === 'Bone') {
      clonedBoneMap.set(obj.name, obj as THREE.Bone)
    }
  })

  for (const comp of components) {
    if (comp.id === 'skeleton') continue

    const mesh = comp.mesh.clone()

    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      // Rebind to cloned bones so the skinned mesh deforms with the correct skeleton.
      const sm = mesh as THREE.SkinnedMesh
      const origSkeleton = sm.skeleton
      const newBones = origSkeleton.bones.map((b) => clonedBoneMap.get(b.name) ?? b)
      const newBoneInverses = origSkeleton.boneInverses.map((m) => m.clone())
      const newSkeleton = new THREE.Skeleton(newBones, newBoneInverses)
      sm.bind(newSkeleton, sm.bindMatrix.clone())
      root.add(sm)
    } else if (comp.mesh.parent !== null) {
      // Live scene mesh — bake world-space transform so it appears correctly
      // regardless of the Armature's 0.01 scale.
      comp.mesh.updateWorldMatrix(true, false)
      mesh.matrixAutoUpdate = false
      mesh.matrix.copy(comp.mesh.matrixWorld)
      mesh.matrixWorld.copy(comp.mesh.matrixWorld)
      root.add(mesh)
    } else {
      // Formatter-generated mesh (no parent in scene).
      // Two sub-cases, both render correctly:
      //   a) Combined/decimated mesh: world-baked vertices + identity matrix.
      //      matrixWorld = root.matrixWorld × identity = identity → vertices at world pos.
      //   b) Per-bit atlas/decimated proxy: local-space vertices + world matrix in .matrix.
      //      matrixAutoUpdate=false so Three.js uses .matrix directly.
      //      matrixWorld = root.matrixWorld × world_matrix = world_matrix → vertices at world pos.
      root.add(mesh)
    }
  }

  // Collect stats by traversing the assembled root.
  // Mirrors collectStats() in ExportQualityDebug.tsx but inlined to avoid a
  // cross-module dependency.
  const meshStatsArr: PipelineStepResult['meshStats'] = []
  const matUuids = new Set<string>()
  let triCount = 0
  let meshCount = 0
  let skinnedMeshCount = 0

  root.traverse((obj) => {
    const m = obj as THREE.Mesh
    if (!m.isMesh) return
    // Skip the invisible skeleton carrier SkinnedMesh (no geometry)
    const geo = m.geometry
    if (!geo || !geo.attributes.position) return

    const tris = Math.round(
      geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3
    )
    const verts = geo.attributes.position.count
    const rawMat = Array.isArray(m.material) ? m.material[0] : m.material
    // textureDim
    let texDim = 'unknown'
    if (rawMat) {
      const stdMat = rawMat as THREE.MeshStandardMaterial
      if (stdMat.map?.image) {
        const img = stdMat.map.image as HTMLImageElement | ImageBitmap
        const w = (img as HTMLImageElement).naturalWidth ?? (img as ImageBitmap).width ?? 0
        const h = (img as HTMLImageElement).naturalHeight ?? (img as ImageBitmap).height ?? 0
        texDim = w && h ? `${w}×${h}` : 'image?'
      } else {
        const c = stdMat.color
        if (c) {
          texDim = `rgb(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)})`
        } else {
          texDim = 'solid colour'
        }
      }
    }
    const matArr = Array.isArray(m.material) ? m.material : [m.material]
    matArr.forEach((mt) => mt && matUuids.add(mt.uuid))

    if ((m as THREE.SkinnedMesh).isSkinnedMesh) skinnedMeshCount++
    triCount += tris
    meshCount++
    meshStatsArr.push({
      name: m.name || '(unnamed)',
      triangles: tris,
      vertices: verts,
      textureDim: texDim,
      materialName: rawMat ? (rawMat.name || rawMat.type) : 'none',
    })
  })

  return {
    label,
    formatterName,
    scene: root,
    triCount,
    meshCount,
    materialCount: matUuids.size,
    skinnedMeshCount,
    meshStats: meshStatsArr,
  }
}

// ---------------------------------------------------------------------------
// Internal helpers — produce typed ValidationIssues for system-level failures
// (e.g. skeleton not loaded) that are outside the normal validator pipeline.
// ---------------------------------------------------------------------------
function sysErr(message: string): ValidationIssue {
  return { rule: 'system', message, severity: 'error' }
}
function sysWarn(message: string): ValidationIssue {
  return { rule: 'system', message, severity: 'warning' }
}

/**
 * Assemble, format, validate, and export the avatar.
 *
 * @param placedBits   - The array of placed bit instances from the avatar store
 * @param options      - Target platform and avatar name
 */
export async function exportAvatar(
  placedBits: BitInstance[],
  options: GLBExportOptions
): Promise<GLBExportResult> {
  const { targetId, avatarName, format = 'glb' } = options

  // -------------------------------------------------------------------------
  // Look up export target
  // -------------------------------------------------------------------------
  const target = getExportTarget(targetId)
  if (!target) {
    return {
      success: false,
      warnings: [],
      errors: [sysErr(`Unknown export target: "${targetId}". Available targets: vrchat-pc, vrchat-quest, generic.`)],
    }
  }

  // -------------------------------------------------------------------------
  // Resolve processing options (target defaults + user overrides)
  // -------------------------------------------------------------------------
  const resolvedProcessing = mergeProcessingOptions(target.defaultProcessing, options.processing)

  // Pre-load wasm if decimation is active — avoids blocking mid-pipeline
  if (resolvedProcessing.decimation.enabled) {
    await initMeshopt()
  }

  // -------------------------------------------------------------------------
  // Gather skeleton
  // -------------------------------------------------------------------------
  const skeletonScene = _skeletonGLTFScene
  if (!skeletonScene) {
    return {
      success: false,
      warnings: [],
      errors: [sysErr('Skeleton scene is not loaded. Open the editor and wait for the skeleton to finish loading.')],
    }
  }

  const skeletonData = getActiveSkeleton()
  if (!skeletonData) {
    return {
      success: false,
      warnings: [],
      errors: [sysErr('Skeleton data is not initialised. Please wait for the editor to finish loading.')],
    }
  }

  // -------------------------------------------------------------------------
  // Apply bind pose to live skeleton
  //
  // Must happen BEFORE the SkinnedMesh synthesis so that the boneInverse
  // matrices (bind matrices) capture the posed state.  The finally block below
  // restores every bone that was touched after the GLB is serialised.
  // -------------------------------------------------------------------------

  // Debug capture — pre-export pose (live bones before applyPose modifies them)
  const debugAccum: {
    preExportPose?: ReturnType<typeof captureBoneSnapshot>
    preExportReference?: ReturnType<typeof captureBoneSnapshot>
    postExportPose?: ReturnType<typeof captureBoneSnapshot>
    postExportReference?: ReturnType<typeof captureBoneSnapshot>
  } = {}

  if (options.debugSkeletonCapture) {
    const liveBoneMap = getBoneObjects() as Map<string, THREE.Object3D>
    const liveBoneArr = skeletonData.boneNames
      .map((name) => liveBoneMap.get(name))
      .filter((b): b is THREE.Object3D => !!b)
    debugAccum.preExportPose = captureBoneSnapshot(liveBoneArr)

    // Static bind pose reference — from the live skeleton's original boneInverses.
    // These are set at GLB load time from the file's inverseBindMatrices and never
    // touched by animation.  inv(boneInverses[i]) = bone.matrixWorld at bind time
    // which for Mixamo skeletons is Y-up, metres (after the +90°X armature rotation
    // and 0.01 scale cancel out). Captured HERE, before applyPose(), so it is
    // guaranteed to be animation-independent.
    let liveSkinnedMesh: THREE.SkinnedMesh | null = null
    skeletonScene.traverse((obj) => {
      if (!liveSkinnedMesh && (obj as THREE.SkinnedMesh).isSkinnedMesh) {
        liveSkinnedMesh = obj as THREE.SkinnedMesh
      }
    })
    if (liveSkinnedMesh) {
      const liveSkel = (liveSkinnedMesh as THREE.SkinnedMesh).skeleton
      debugAccum.preExportReference = captureBoneSnapshotFromInverses(
        liveSkel.bones as unknown as THREE.Object3D[],
        liveSkel.boneInverses
      )
    }
  }

  let poseSnapshot: PoseBoneSnapshot | null = null
  if (options.poseId) {
    const liveBones = getBoneObjects() as Map<string, THREE.Object3D>
    poseSnapshot = await applyPose(liveBones, options.poseId)
    console.log(`[glbExport] Applied ${options.poseId} to live skeleton (${poseSnapshot.size} bones modified).`)
  }

  // Declared before try{} so the finally block can restore them if the Z-up
  // bake was temporarily applied to the live scene (see below).
  let _liveZUpBakeChildren: THREE.Object3D[] = []
  const _liveZUpBakeSavedPositions: THREE.Vector3[] = []

  try {
  // -------------------------------------------------------------------------
  // Clone skeleton scene early — before synthesising the carrier SkinnedMesh.
  //
  // Building the skeleton carrier from CLONED bones (not live-scene bones)
  // ensures that the SkinnedMesh joint references point to nodes that are
  // actually present in the export scene, so GLTFExporter writes correct
  // joint indices.
  // -------------------------------------------------------------------------
  const skeletonClone = skeletonScene.clone(true)
  stripHelperGeometry(skeletonClone)
  // Remove bit groups so formatter output is the only source of bit geometry.
  // (Bits are parented to live bone objects which are inside skeletonScene,
  //  so skeletonScene.clone(true) would otherwise include every unprocessed bit.)
  stripBitGroups(skeletonClone)

  // Build a name→node map from the cloned scene for bone lookup.
  const clonedBoneMap = new Map<string, THREE.Object3D>()
  skeletonClone.traverse((obj) => { clonedBoneMap.set(obj.name, obj) })

  // Bake Armature scale into bone positions so the exported GLB has a clean
  // scale-1 Armature with bones stored in metres.
  //
  // The Mixamo FBX→GLB pipeline leaves the Armature node at scale [0.01, 0.01, 0.01]
  // with all bone translations in centimetres. Applications (Blender, Unity, VRChat)
  // expect avatars with no scale on the root armature node and bones positioned in
  // metres. When the 0.01 scale is preserved in the export, users see the armature
  // as 100× oversized after importing (applying scale in Blender or importing into
  // Unity causes the skeleton to balloon to centimetre-unit proportions).
  //
  // After baking, armatureNode.scale = (1,1,1) and all bone LOCAL positions are in metres.
  // We then call skeletonClone.updateMatrixWorld(true) to propagate the new armature
  // transform through the full hierarchy — bone world matrices will now be in metres.
  // The boneInverses computed below (from bone.matrixWorld) will reflect this correctly.
  // zUpBakeQuat is hoisted here (outside if(armatureNode)) so the formatter
  // pipeline below can read it to decide whether to temporarily patch the
  // live scene's armature children for correct vertex baking.
  let zUpBakeQuat: THREE.Quaternion | null = null
  const armatureNode = clonedBoneMap.get('Armature')
  if (armatureNode) {
    const armScale = armatureNode.scale.clone()
    if (Math.abs(armScale.x - 1) > 1e-5 || Math.abs(armScale.y - 1) > 1e-5 || Math.abs(armScale.z - 1) > 1e-5) {
      armatureNode.traverse((child) => {
        if (child === armatureNode) return
        child.position.multiply(armScale)
        child.updateMatrix()
      })
      armatureNode.scale.set(1, 1, 1)
      armatureNode.updateMatrix()
      console.log(`[glbExport] Baked Armature scale [${armScale.x.toFixed(4)}, ${armScale.y.toFixed(4)}, ${armScale.z.toFixed(4)}] into bone positions.`)
    }

    // Bake the Armature's original +90°X rotation into direct-child bone
    // positions AND quaternions.
    //
    // ROOT CAUSE: The Mixamo skeleton GLB stores the Armature with a +90°X
    // quaternion ([0.7071,0,0,0.7071]) that converts Blender's Z-up space to
    // Three.js Y-up.  Skeleton.tsx resets this to identity so Mixamo animation
    // clips play correctly at runtime without a coordinate mismatch.  After
    // that reset the root bone (Hips) LOCAL position is still in Z-up Blender
    // cm units: roughly (0.16, 1.11, -106.13) cm, so after the scale bake
    // above it sits at (0.001, 0.011, -1.061) m — almost exactly on the
    // ground plane, producing the "starburst at origin" in Blender and
    // "mesh explosion" in Unity Humanoid mode.
    //
    // FIX: detect this situation geometrically (Hips z << 0, y ≈ 0 after bake)
    // and apply the inverse conversion.  Using geometry rather than a stored
    // module variable makes the fix robust to React/R3F's GLB asset cache: on
    // second component mount useLoader returns the already-mutated scene with
    // identity armature rotation, so any stored-quat approach silently fails.
    //
    // For each DIRECT CHILD only (typically just Hips):
    //   position.applyQuaternion(+90°X) → Z-up metres → Y-up metres
    //   quaternion.premultiply(+90°X)   → Rx(+90°)×Rx(-90°) = identity world rot
    // Deeper bones are parent-relative and don't need this treatment.
    const rootChild = armatureNode.children[0]
    if (rootChild && rootChild.position.z < -0.5 && Math.abs(rootChild.position.y) < 0.1) {
      // Geometric detection: root bone is in Z-up orientation after scale bake.
      // Use the stored quat if available (more precise), otherwise the known
      // Mixamo +90°X constant.
      zUpBakeQuat = _armatureOriginalQuat ?? new THREE.Quaternion(
        0.7071067811865476, 0, 0, 0.7071067811865476
      )
    }
    if (zUpBakeQuat) {
      for (const child of armatureNode.children) {
        child.position.applyQuaternion(zUpBakeQuat)
        child.quaternion.premultiply(zUpBakeQuat)
        child.updateMatrix()
      }
      console.log('[glbExport] Baked Z-up armature rotation into root bone positions + orientations.')
    }
  }

  // Apply target-specific structural patches (e.g. reparent Neck/Shoulders to
  // the correct Chest bone for VRChat) BEFORE the validator runs so the
  // hierarchy is correct when validation checks parent relationships.
  if (target.patches?.length) {
    applySkeletonPatches(clonedBoneMap, target.patches)
    console.log(`[glbExport] Applied ${target.patches.length} skeleton patch(es) for target "${targetId}".`)
  }

  // Re-propagate world matrices from the clone root after the armature bake and any
  // skeleton patches.  Three.js updateMatrixWorld(force) on a child reads parent.matrixWorld
  // as-is — it does NOT re-compute the parent.  Calling it from the scene root ensures the
  // full parent→child chain is evaluated in the correct order with up-to-date transforms.
  // Without this, the stale matrixWorld on armatureNode (still holding the pre-bake S(0.01)
  // after updateMatrix() ran on it) would propagate 100× wrong translations into boneInverses.
  skeletonClone.updateMatrixWorld(true)

  // Debug capture — post-export pose (cloned bones after all baking, matrices now in metres)
  if (options.debugSkeletonCapture) {
    const clonedBoneArr = skeletonData.boneNames
      .map((name) => clonedBoneMap.get(name))
      .filter((b): b is THREE.Object3D => !!b)
    debugAccum.postExportPose = captureBoneSnapshot(clonedBoneArr)
  }

  // -------------------------------------------------------------------------
  // Synthesise the SkinnedMesh skeleton carrier from cloned bone nodes.
  // -------------------------------------------------------------------------
  let foundMesh: THREE.SkinnedMesh | null = null

  // Check if the cloned scene already carries a SkinnedMesh (future-proof).
  skeletonClone.traverse((obj) => {
    if (!foundMesh && (obj as THREE.SkinnedMesh).isSkinnedMesh) {
      foundMesh = obj as THREE.SkinnedMesh
    }
  })

  if (!foundMesh) {
    const clonedBones: THREE.Bone[] = []
    for (const boneName of skeletonData.boneNames) {
      const b = clonedBoneMap.get(boneName)
      if (b) clonedBones.push(b as unknown as THREE.Bone)
    }

    if (clonedBones.length === 0) {
      return {
        success: false,
        warnings: [],
        errors: [sysErr('No bones found in skeleton scene. Make sure the editor has finished loading the skeleton before exporting.')],
      }
    }

    // World matrices are already current — skeletonClone.updateMatrixWorld(true)
    // was called above after the armature bake, propagating from root → children.
    const boneInverses = clonedBones.map((b) => {
      const inv = new THREE.Matrix4()
      inv.copy(b.matrixWorld).invert()
      return inv
    })

    const skeleton = new THREE.Skeleton(clonedBones, boneInverses)
    const carrierGeo = new THREE.BufferGeometry()
    const carrierMat = new THREE.MeshBasicMaterial({ visible: false })
    foundMesh = new THREE.SkinnedMesh(carrierGeo, carrierMat)
    foundMesh.name = 'SkeletonCarrier'
    foundMesh.bind(skeleton, new THREE.Matrix4())

    console.log(`[glbExport] Synthesised skeleton carrier with ${clonedBones.length} cloned bones.`)
  }

  // postExportReference: inv(carrier boneInverses) — the bind pose as stored in the
  // exported GLB's inverseBindMatrices. Computed from cloned bone.matrixWorld AFTER
  // armature bake and poseId application (Y-up, metres). Comparing this against
  // preExportReference (live skeleton boneInverses, load-time static) reveals whether
  // the export pipeline changed the bind pose — e.g. due to poseId or bake differences.
  if (options.debugSkeletonCapture && foundMesh) {
    const finalSkel = foundMesh.skeleton
    const bonesAsObj = finalSkel.bones as unknown as THREE.Object3D[]
    debugAccum.postExportReference = captureBoneSnapshotFromInverses(bonesAsObj, finalSkel.boneInverses)
  }

  // -------------------------------------------------------------------------
  // Build ExportComponent list
  // -------------------------------------------------------------------------
  const components: ExportComponent[] = []

  // Skeleton component
  components.push({
    id: 'skeleton',
    boneName: null,
    mesh: foundMesh,
    originalName: foundMesh.name || 'Skeleton',
  })

  // Placed bit components
  //
  // TransformableBit sets userData.instanceId on the <group> element, NOT on
  // the child meshes inside the loaded GLB.  Searching for isMesh+instanceId
  // therefore never matches.  We find the group by instanceId, then collect
  // every static Mesh inside it as a separate ExportComponent so the formatter
  // pipeline sees all geometry.
  for (const bit of placedBits) {
    const boneObj = getBoneObject(bit.jointId)
    if (!boneObj) continue

    // Find the root group tagged with this bit's instanceId.
    // TransformableBit sets userData.instanceId on the <group> element, so it's
    // on a THREE.Group, not on any child Mesh.
    // Use an array to avoid TypeScript narrowing issues with callback assignments.
    const bitGroupArr: THREE.Object3D[] = []
    boneObj.traverse((child) => {
      if (bitGroupArr.length === 0 && child.userData?.instanceId === bit.id) {
        bitGroupArr.push(child)
      }
    })

    if (bitGroupArr.length === 0) {
      // Wider fallback: search the whole scene
      skeletonScene.parent?.traverse((child) => {
        if (bitGroupArr.length === 0 && child.userData?.instanceId === bit.id) {
          bitGroupArr.push(child)
        }
      })
    }

    if (bitGroupArr.length === 0) {
      console.warn(`[glbExport] Could not find bit group for instance "${bit.id}" (bitId: ${bit.bitId}, joint: ${bit.jointId}) — this bit will be missing from the export.`)
      continue
    }
    const bitGroup = bitGroupArr[0]

    // Reassign to const so TypeScript control-flow analysis tracks the non-null type.
    const resolvedBitGroup = bitGroup

    // Collect all meshes within the bit group — both static Mesh and SkinnedMesh.
    // Some bit GLBs export their geometry as SkinnedMesh (e.g. armor pieces originally
    // rigged as part of a full character). Including them here allows
    // rigidSkinParentedMeshes to re-bind them to the shared avatar skeleton.
    // Multi-mesh bits (e.g. separate visor + frame meshes) get one component each.
    let subIdx = 0
    resolvedBitGroup.traverse((child) => {
      const m = child as THREE.Mesh
      if (m.isMesh) {
        components.push({
          id: subIdx === 0 ? bit.id : `${bit.id}_m${subIdx}`,
          boneName: bit.jointId,
          mesh: m,
          originalName: m.name || `bit_${bit.bitId}`,
        })
        subIdx++
      }
    })
    if (subIdx === 0) {
      console.warn(`[glbExport] Bit "${bit.bitId}" (joint: ${bit.jointId}): no mesh found — this bit will be missing from the export.`)
    } else {
      console.log(`[glbExport] Bit "${bit.bitId}" (joint: ${bit.jointId}): found ${subIdx} mesh(es)`)
    }
  }

  // -------------------------------------------------------------------------
  // Temporarily patch live scene for correct bit-vertex world positions
  //
  // Bit mesh vertices are baked from the LIVE scene's matrixWorld inside the
  // formatter pipeline (meshCombiner / rigidSkinParentedMeshes both call
  // geo.applyMatrix4(mesh.matrixWorld)). When the Z-up bake fired on the
  // CLONED skeleton above, it corrected cloned bone positions to Y-up metres.
  // Without the same correction on the LIVE scene, live Armature children
  // (Hips and siblings) still sit at their Z-up starburst world positions, so
  // bit vertices get baked at starburst coords while TransformLink matrices
  // are in correct Y-up space → Unity/Blender see "bones near origin" and
  // extra transforms on meshes.
  //
  // Fix: apply position.applyQuaternion(zUpBakeQuat) to the live Armature's
  // direct children (same operation applied to the clone). The live Armature
  // scale (0.01) is still in effect, so multiplying by 0.01 after the quat
  // rotation converts cm Z-up positions to the same Y-up metres as the clone.
  // Only position is changed here (NOT quaternion.premultiply) because the
  // live bone quaternions are already in animation/pose space; what matters for
  // vertex baking is only that the world translation matches the clone.
  //
  // Saved positions are restored in the finally{} block below so the live
  // scene is left unchanged after export.
  // -------------------------------------------------------------------------
  if (zUpBakeQuat) {
    let liveArmatureNode: THREE.Object3D | null = null
    skeletonScene.traverse((obj) => {
      if (!liveArmatureNode && obj.name === 'Armature') liveArmatureNode = obj
    })
    if (liveArmatureNode) {
      for (const child of (liveArmatureNode as THREE.Object3D).children) {
        _liveZUpBakeChildren.push(child)
        _liveZUpBakeSavedPositions.push(child.position.clone())
        child.position.applyQuaternion(zUpBakeQuat)
        child.updateMatrix()
      }
      skeletonScene.updateMatrixWorld(true)
      console.log('[glbExport] Temporarily applied Z-up bake to live scene for vertex baking.')
    }
  }

  // -------------------------------------------------------------------------
  // Run formatter pipeline
  //
  // The three batch formatters (meshCombiner, decimateMeshes, buildTextureAtlas)
  // are injected right before rigidSkinParentedMeshes in the pipeline so that:
  //   1. Meshes are combined while still static (no double-transform risk)
  //   2. Decimation runs on already-combined meshes (fewer meshes = faster)
  //   3. UV remapping happens after decimation (fewer tris = less UV waste)
  //   4. rigidSkinParentedMeshes wraps the final geometry in SkinnedMesh + bind
  // -------------------------------------------------------------------------
  const rigidSkinIdx = target.formatters.findIndex((f) => f.name === 'rigidSkinParentedMeshes')
  let extendedFormatters = target.formatters.filter((f) => f.name !== 'flattenStaticMeshes')

  if (rigidSkinIdx >= 0) {
    // Inject batch formatters immediately before rigidSkinParentedMeshes
    const skinIdx = extendedFormatters.findIndex((f) => f.name === 'rigidSkinParentedMeshes')
    extendedFormatters = [
      ...extendedFormatters.slice(0, skinIdx),
      meshCombiner,
      decimateMeshes,
      buildTextureAtlas,
      textureDownscaler,
      ...extendedFormatters.slice(skinIdx),
    ]
  } else {
    // Target has no rigidSkin (parented/generic) — append batch formatters at end
    extendedFormatters = [...extendedFormatters, meshCombiner, decimateMeshes, buildTextureAtlas, textureDownscaler]
  }

  const contextBase: Omit<FormatterContext, 'allComponents' | 'meta'> = {
    target: {
      id: target.id,
      label: target.label,
      limits: target.limits,
    },
    avatarName,
    skeletonData,
    processing: resolvedProcessing,
  }

  // When captureSteps is requested, run the pipeline step-by-step so we can
  // snapshot ExportComponent[] after each named formatter stage.  Otherwise
  // use the standard applyFormatters batch runner.
  type PipelineSnapshot = { formatterName: string; components: ExportComponent[] }
  const pipelineSnapshots: PipelineSnapshot[] = []

  let formatted: ExportComponent[]
  let meta: FormatterMeta

  if (options.captureSteps) {
    // Capture the initial "raw" state before any formatters run.
    pipelineSnapshots.push({ formatterName: 'raw', components: [...components] })

    const captureMeta: FormatterMeta = {
      estimatedTriangles: 0,
      estimatedBones: 0,
      skinnedMeshCount: 0,
      staticMeshCount: 0,
      materialCount: 0,
      warnings: [],
    }
    let current = [...components]
    for (const formatter of extendedFormatters) {
      const ctx: FormatterContext = { ...contextBase, allComponents: current, meta: captureMeta }
      if (formatter.applyAll) {
        current = formatter.applyAll(current, ctx)
      } else {
        current = current.map((comp) => formatter.apply(comp, ctx))
      }
      if (STEP_CAPTURE_POINTS.has(formatter.name)) {
        pipelineSnapshots.push({ formatterName: formatter.name, components: [...current] })
      }
    }
    formatted = current
    meta = captureMeta
  } else {
    const result = applyFormatters(components, extendedFormatters, contextBase)
    formatted = result.components
    meta = result.meta
  }

  // Carry over any warnings generated during formatting
  const formatterWarnings = [...meta.warnings]

  console.log(`[glbExport] Pipeline complete: ${formatted.length} components (${formatted.filter(c => c.id !== 'skeleton').length} bits). Warnings: ${meta.warnings.length}`)

  // -------------------------------------------------------------------------
  // Second-pass patch application — belt-and-suspenders
  //
  // Patches were already applied to clonedBoneMap before synthesis.  Apply
  // them once more on the FINAL formatted carrier's skeleton.bones so the
  // validator is guaranteed to see corrected parent relationships even if a
  // formatter step recreated or reordered bone references.
  // -------------------------------------------------------------------------
  const autoPatchWarnings: string[] = []
  if (target.patches?.length) {
    const skeletonComp = formatted.find((c) => c.id === 'skeleton')
    const sm = skeletonComp?.mesh as THREE.SkinnedMesh | undefined
    if (sm?.isSkinnedMesh && sm.skeleton) {
      const finalBoneMap = new Map<string, THREE.Object3D>()
      sm.skeleton.bones.forEach((b) => finalBoneMap.set(b.name, b))
      const changed = applySkeletonPatches(finalBoneMap, target.patches)
      if (changed > 0) {
        console.log(`[glbExport] Second-pass: auto-corrected ${changed} bone hierarchy issue(s) for target "${targetId}".`)
        autoPatchWarnings.push(
          `${changed} bone hierarchy issue(s) were automatically corrected for "${targetId}" compatibility (Neck/Shoulder parent reparenting). The download is fully valid.`
        )
      }
    }
  }

  // -------------------------------------------------------------------------
  // Run validator
  // -------------------------------------------------------------------------
  const validation = target.validator(formatted, skeletonData, target.limits, meta)

  if (!validation.valid) {
    return {
      success: false,
      warnings: [
        ...formatterWarnings.map(sysWarn),
        ...autoPatchWarnings.map(sysWarn),
        ...validation.warnings,
      ],
      errors: validation.errors,
    }
  }

  // -------------------------------------------------------------------------
  // Build pipeline step preview scenes (when captureSteps requested)
  //
  // This MUST be done before the assembly loop below, because that loop calls
  // targetBone.add(clonedMesh) which mutates skeletonClone's bone children.
  // assembleStepPreviewScene clones skeletonClone, so a clean copy is needed.
  // -------------------------------------------------------------------------
  const steps: PipelineStepResult[] | undefined = options.captureSteps
    ? pipelineSnapshots.map((snap) =>
        assembleStepPreviewScene(
          STEP_LABELS[snap.formatterName] ?? snap.formatterName,
          snap.formatterName,
          snap.components,
          skeletonClone  // clean at this point — bit meshes added after this block
        )
      )
    : undefined

  // -------------------------------------------------------------------------
  // Assemble export scene
  // -------------------------------------------------------------------------
  const exportScene = new THREE.Group()
  exportScene.name = sanitizeFilename(avatarName)

  // The skeleton clone is already stripped of helper geometry and bit groups.
  exportScene.add(skeletonClone)

  // Ensure bone world matrices in the export scene are computed before we use
  // them to calculate bone-local transforms for static bit meshes below.
  exportScene.updateMatrixWorld(true)

  // Add bit meshes from the formatter output.
  for (const comp of formatted) {
    if (comp.id === 'skeleton') continue

    const clonedMesh = comp.mesh.clone()
    clonedMesh.name = comp.originalName

    // SkinnedMeshes must sit at scene root — their skinIndex / skinWeight
    // attributes and boneInverse matrices already encode bone attachment.
    // Parenting a SkinnedMesh to one of its own bones would double-apply
    // that bone's transform and corrupt vertex positions.
    if ((clonedMesh as THREE.SkinnedMesh).isSkinnedMesh) {
      exportScene.add(clonedMesh)
    } else if (comp.boneName) {
      // Static mesh — parent to its bone in the cloned skeleton.
      let targetBone: THREE.Object3D | null = null
      skeletonClone.traverse((obj) => {
        if (!targetBone && obj.name === comp.boneName) {
          targetBone = obj
        }
      })
      if (targetBone) {
        // Bake world-space transform into bone-local coordinates.
        //
        // Works correctly for all three mesh provenance cases:
        //   live scene mesh  — updateWorldMatrix traverses parent chain
        //   decimated proxy  — matrixAutoUpdate=false, matrix==matrixWorld explicitly set
        //   atlas-cloned mesh — same proxy pattern (atlas now mirrors decimator)
        // The old `parent !== null` guard broke the atlas case because the atlas
        // clones detach the mesh from its parent while preserving matrixWorld.
        comp.mesh.updateWorldMatrix(true, false)
        const boneWorldInv = new THREE.Matrix4()
          .copy((targetBone as THREE.Object3D).matrixWorld)
          .invert()
        boneWorldInv
          .multiply(comp.mesh.matrixWorld)
          .decompose(clonedMesh.position, clonedMesh.quaternion, clonedMesh.scale)
        // Rebuild clonedMesh.matrix from the decomposed local p/q/s.
        // Formatter-generated proxies (decimateMeshes, buildTextureAtlas) set
        // matrixAutoUpdate=false and store the world matrix in .matrix.  Without
        // this explicit sync, GLTFExporter reads the world matrix as the node's
        // local transform (GLTFExporter only calls updateMatrix() when
        // matrixAutoUpdate=true), causing the mesh to appear at a double-applied
        // bone transform (0.01 armature scale × 0.01 again = 0.0001×, invisible).
        clonedMesh.updateMatrix()
        ;(targetBone as THREE.Object3D).add(clonedMesh)
      } else {
        exportScene.add(clonedMesh)
      }
    } else {
      exportScene.add(clonedMesh)
    }
  }

  // -------------------------------------------------------------------------
  // Serialize — GLB (GLTFExporter) or FBX (custom binary writer)
  // -------------------------------------------------------------------------

  const sharedWarnings = [
    ...formatterWarnings.map(sysWarn),
    ...autoPatchWarnings.map(sysWarn),
    ...validation.warnings,
  ]

  if (format === 'fbx') {
    // FBX path: pass the post-formatter component list directly to the exporter.
    // It reads the skeleton from the 'skeleton' component's SkinnedMesh and
    // writes all bit SkinnedMesh components as mesh+deformer nodes.
    try {
      // Extract texture maps from each bit mesh's material so the FBX embeds
      // the atlas images (albedo, ORM, normal, emissive) alongside geometry.
      const meshComps = formatted.filter(c => c.id !== 'skeleton' && (c.mesh as THREE.SkinnedMesh).isSkinnedMesh)
      const perMeshTextures = meshComps.map((comp) => {
        const rawMat = Array.isArray(comp.mesh.material) ? comp.mesh.material[0] : comp.mesh.material
        return rawMat ? extractMaterialTextures(rawMat) : null
      })

      const fbxResult = exportAvatarFBX(formatted, avatarName, perMeshTextures, options.debugSkeletonCapture, options.allowSkeletonOnly)
      const blob = fbxResult.blob

      let fbxSkeletonDebug: SkeletonDebugCapture | undefined
      if (
        options.debugSkeletonCapture &&
        fbxResult.debugCapture &&
        debugAccum.preExportPose
      ) {
        fbxSkeletonDebug = {
          format: 'fbx',
          preExportPose: debugAccum.preExportPose,
          postExportPose: fbxResult.debugCapture.postExportPose,
          // preExportReference may be undefined if no live SkinnedMesh was found
          preExportReference: debugAccum.preExportReference ?? [],
          postExportReference: fbxResult.debugCapture.postExportReference,
        }
      }

      return {
        success: true,
        warnings: sharedWarnings,
        errors: [],
        blob,
        filename: `${sanitizeFilename(avatarName)}.fbx`,
        steps,
        skeletonDebug: fbxSkeletonDebug,
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return {
        success: false,
        warnings: formatterWarnings.map(sysWarn),
        errors: [sysErr(`FBX export failed: ${message}`)],
      }
    }
  }

  if (format === 'usdz') {
    try {
      const { blob, filename } = await exportAvatarUSD(formatted, avatarName, skeletonData)
      return {
        success: true,
        warnings: sharedWarnings,
        errors: [],
        blob,
        filename,
        steps,
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return {
        success: false,
        warnings: [],
        errors: [sysErr(`USDZ export failed: ${message}`)],
      }
    }
  }

  // GLB path (default)
  const exporter = new GLTFExporter()

  /* eslint-disable @typescript-eslint/no-explicit-any */
  const exportOptions: any = {
    binary: target.exportOptions.binary,
    embedImages: target.exportOptions.embedImages,
  }

  if (!target.exportOptions.animations) {
    exportOptions.animations = []
  }

  try {
    const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        exportScene,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result)
          } else {
            // GLTF JSON mode (shouldn't happen with binary:true)
            const str = JSON.stringify(result)
            const encoder = new TextEncoder()
            resolve(encoder.encode(str).buffer)
          }
        },
        (error) => reject(error),
        exportOptions
      )
    })

    const blob = new Blob([glbBuffer], { type: 'model/gltf-binary' })

    let glbSkeletonDebug: SkeletonDebugCapture | undefined
    if (
      options.debugSkeletonCapture &&
      debugAccum.preExportPose &&
      debugAccum.postExportPose &&
      debugAccum.postExportReference
    ) {
      glbSkeletonDebug = {
        format: 'glb',
        preExportPose: debugAccum.preExportPose,
        preExportReference: debugAccum.preExportReference ?? [],
        postExportPose: debugAccum.postExportPose,
        postExportReference: debugAccum.postExportReference,
      }
    }

    return {
      success: true,
      warnings: sharedWarnings,
      errors: [],
      blob,
      filename: `${sanitizeFilename(avatarName)}.glb`,
      steps,
      skeletonDebug: glbSkeletonDebug,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      warnings: formatterWarnings.map(sysWarn),
      errors: [sysErr(`GLTFExporter failed: ${message}`)],
    }
  }

  } finally {
    // Restore live armature children positions that were temporarily patched
    // for correct Z-up → Y-up vertex baking.
    if (_liveZUpBakeChildren.length > 0) {
      _liveZUpBakeChildren.forEach((child, i) => {
        child.position.copy(_liveZUpBakeSavedPositions[i])
        child.updateMatrix()
      })
      skeletonScene.updateMatrixWorld(true)
      console.log('[glbExport] Restored live scene armature children positions.')
    }

    // Restore every bone rotated by applyPose so the live scene is unchanged.
    if (poseSnapshot) {
      restoreSnapshot(getBoneObjects() as Map<string, THREE.Object3D>, poseSnapshot)
      console.log('[glbExport] Restored live skeleton to pre-pose state.')
    }
  }
}

// ---------------------------------------------------------------------------
// Browser download helper
// ---------------------------------------------------------------------------

/**
 * Trigger a browser download for any avatar export blob.
 *
 * @param blob     - The export Blob (GLB or FBX)
 * @param filename - Exact filename for the download (e.g. "my_avatar.fbx").
 *                   Falls back to "<avatarName>.glb" when omitted (legacy callers).
 * @param avatarName - Used only when `filename` is omitted.
 */
export function downloadGLB(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sanitizeFilename(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9-_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '') || 'avatar'
}
