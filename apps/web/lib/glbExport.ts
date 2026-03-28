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
import type { BitInstance } from './avatarStore'
import { getBoneObject, getBoneObjects, getActiveSkeleton } from './skeleton'
import { applyFormatters, type ExportComponent, type FormatterContext, type FormatterMeta } from './exportFormatter'
import { getExportTarget } from './exportTargets/index'
import type { ValidationIssue } from './validators/vrchat'
import { applyPose, restoreSnapshot, type PoseId, type BoneSnapshot } from './skeletonPoser'
import { mergeProcessingOptions, type ExportProcessingOptions } from './exportProcessingOptions'
import { applySkeletonPatches } from './skeletonPatcher'
import { meshCombiner } from './formatters/meshCombiner'
import { decimateMeshes, initMeshopt } from './formatters/meshDecimator'
import { buildTextureAtlas } from './formatters/textureAtlas'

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
}

export interface GLBExportResult {
  success: boolean
  /** Blocking issues — download is prevented until all are resolved */
  errors: ValidationIssue[]
  /** Non-blocking notes (performance warnings, etc.) */
  warnings: ValidationIssue[]
  blob?: Blob
  /** Pipeline step preview scenes. Only populated when options.captureSteps is true. */
  steps?: PipelineStepResult[]
}

/**
 * A single stage in the formatter pipeline, captured as a directly-renderable
 * Three.js scene (no GLTF round-trip).  Returned by exportAvatarGLB when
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
  'rigidSkinParentedMeshes',
])

const STEP_LABELS: Record<string, string> = {
  raw: 'Raw (scene)',
  meshCombiner: 'Mesh Combiner',
  decimateMeshes: 'Decimation',
  buildTextureAtlas: 'Texture Atlas',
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
 * Assemble, format, validate, and export the avatar as a .glb file.
 *
 * @param placedBits   - The array of placed bit instances from the avatar store
 * @param options      - Target platform and avatar name
 */
export async function exportAvatarGLB(
  placedBits: BitInstance[],
  options: GLBExportOptions
): Promise<GLBExportResult> {
  const { targetId, avatarName } = options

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
  let poseSnapshot: BoneSnapshot | null = null
  if (options.poseId) {
    const liveBones = getBoneObjects() as Map<string, THREE.Object3D>
    poseSnapshot = await applyPose(liveBones, options.poseId)
    console.log(`[glbExport] Applied ${options.poseId} to live skeleton (${poseSnapshot.size} bones modified).`)
  }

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
  // This operation does NOT change any bone world matrix; it merely redistributes
  // the Armature scale into each descendant's local position. The boneInverse
  // matrices computed below (from bone.matrixWorld) are therefore identical to what
  // they would have been without this step, and all skinning math is unaffected.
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
  }

  // Apply target-specific structural patches (e.g. reparent Neck/Shoulders to
  // the correct Chest bone for VRChat) BEFORE the validator runs so the
  // hierarchy is correct when validation checks parent relationships.
  if (target.patches?.length) {
    applySkeletonPatches(clonedBoneMap, target.patches)
    console.log(`[glbExport] Applied ${target.patches.length} skeleton patch(es) for target "${targetId}".`)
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

    clonedBones.forEach((b) => b.updateMatrixWorld(true))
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

    // Collect all static meshes within the bit group.
    // Multi-mesh bits (e.g. separate visor + frame meshes) get one component each.
    let subIdx = 0
    resolvedBitGroup.traverse((child) => {
      const m = child as THREE.Mesh
      if (m.isMesh && !(m as unknown as THREE.SkinnedMesh).isSkinnedMesh) {
        components.push({
          id: subIdx === 0 ? bit.id : `${bit.id}_m${subIdx}`,
          boneName: bit.jointId,
          mesh: m,
          originalName: m.name || `bit_${bit.bitId}`,
        })
        subIdx++
      }
    })
    console.log(`[glbExport] Bit "${bit.bitId}" (joint: ${bit.jointId}): found ${subIdx} mesh(es)`)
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
      ...extendedFormatters.slice(skinIdx),
    ]
  } else {
    // Target has no rigidSkin (parented/generic) — append batch formatters at end
    extendedFormatters = [...extendedFormatters, meshCombiner, decimateMeshes, buildTextureAtlas]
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
  // Serialize via GLTFExporter
  // -------------------------------------------------------------------------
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

    return {
      success: true,
      warnings: [
        ...formatterWarnings.map(sysWarn),
        ...autoPatchWarnings.map(sysWarn),
        ...validation.warnings,
      ],
      errors: [],
      blob,
      steps,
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

export function downloadGLB(blob: Blob, avatarName: string): void {
  const filename = `${sanitizeFilename(avatarName)}.glb`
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
