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
import { applyFormatters, type ExportComponent } from './exportFormatter'
import { getExportTarget } from './exportTargets/index'
import type { ValidationIssue } from './validators/vrchat'
import { applyPose, restoreSnapshot, type PoseId, type BoneSnapshot } from './skeletonPoser'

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
}

export interface GLBExportResult {
  success: boolean
  /** Blocking issues — download is prevented until all are resolved */
  errors: ValidationIssue[]
  /** Non-blocking notes (performance warnings, etc.) */
  warnings: ValidationIssue[]
  blob?: Blob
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
  // Find or synthesise the SkinnedMesh that carries the shared skeleton.
  //
  // mixamo_skel.glb is a bone-only armature — it has no SkinnedMesh renderer.
  // We build one synthetically from the bone objects registered by Skeleton.tsx
  // so the formatter pipeline (rigidSkinParentedMeshes) has a THREE.Skeleton to
  // bind bit meshes to.
  // -------------------------------------------------------------------------
  let foundMesh: THREE.SkinnedMesh | null = null

  // First, check if the scene already contains a SkinnedMesh (future-proof)
  skeletonScene.traverse((obj) => {
    if (!foundMesh && (obj as THREE.SkinnedMesh).isSkinnedMesh) {
      foundMesh = obj as THREE.SkinnedMesh
    }
  })

  if (!foundMesh) {
    // Synthesise a SkinnedMesh from the live bone objects map.
    // Collect THREE.Bone instances in the order they appear in skeletonData.boneNames
    // so the bone index mapping is stable.
    const boneObjectsMap = getBoneObjects()
    const bones: THREE.Bone[] = []

    for (const boneName of skeletonData.boneNames) {
      const obj = boneObjectsMap.get(boneName)
      if (obj) {
        // Cast to Bone — Object3Ds from the armature have the same matrix API
        // THREE.Skeleton only needs updateMatrixWorld / matrixWorld, which
        // Object3D fully implements.
        bones.push(obj as unknown as THREE.Bone)
      }
    }

    if (bones.length === 0) {
      return {
        success: false,
        warnings: [],
        errors: [sysErr('No bones found in skeleton scene. Make sure the editor has finished loading the skeleton before exporting.')],
      }
    }

    // Compute bind-pose inverse matrices from current world matrices
    bones.forEach((b) => b.updateMatrixWorld(true))
    const boneInverses = bones.map((b) => {
      const inv = new THREE.Matrix4()
      inv.copy(b.matrixWorld).invert()
      return inv
    })

    const skeleton = new THREE.Skeleton(bones, boneInverses)

    // Empty geometry — this SkinnedMesh is a skeleton carrier, not a renderer.
    // The actual visible mesh comes from the bone-only armature in the scene.
    const carrierGeo = new THREE.BufferGeometry()
    const carrierMat = new THREE.MeshBasicMaterial({ visible: false })
    foundMesh = new THREE.SkinnedMesh(carrierGeo, carrierMat)
    foundMesh.name = 'SkeletonCarrier'
    foundMesh.bind(skeleton, new THREE.Matrix4())

    console.log(`[glbExport] Synthesised skeleton carrier with ${bones.length} bones.`)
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

  // Placed bit components — find the first Mesh in each bit's bone subtree
  for (const bit of placedBits) {
    const boneObj = getBoneObject(bit.jointId)
    if (!boneObj) continue

    let bitMesh: THREE.Mesh | null = null

    // The bit group is parented to the boneObj; find the first Mesh child
    boneObj.traverse((child) => {
      if (!bitMesh && (child as THREE.Mesh).isMesh && child.userData?.instanceId === bit.id) {
        bitMesh = child as THREE.Mesh
      }
    })

    // Fallback: search parent scene for object tagged with this instanceId
    if (!bitMesh) {
      skeletonScene.parent?.traverse((child) => {
        if (!bitMesh && (child as THREE.Mesh).isMesh && child.userData?.instanceId === bit.id) {
          bitMesh = child as THREE.Mesh
        }
      })
    }

    if (bitMesh) {
      components.push({
        id: bit.id,
        boneName: bit.jointId,
        mesh: bitMesh,
        originalName: (bitMesh as THREE.Mesh).name || `bit_${bit.bitId}`,
      })
    }
  }

  // -------------------------------------------------------------------------
  // Run formatter pipeline
  // -------------------------------------------------------------------------
  const { components: formatted, meta } = applyFormatters(
    components,
    target.formatters,
    {
      target: {
        id: target.id,
        label: target.label,
        limits: target.limits,
      },
      avatarName,
      skeletonData,
    }
  )

  // Carry over any warnings generated during formatting
  const formatterWarnings = [...meta.warnings]

  // -------------------------------------------------------------------------
  // Run validator
  // -------------------------------------------------------------------------
  const validation = target.validator(formatted, skeletonData, target.limits, meta)

  if (!validation.valid) {
    return {
      success: false,
      warnings: [
        ...formatterWarnings.map(sysWarn),
        ...validation.warnings,
      ],
      errors: validation.errors,
    }
  }

  // -------------------------------------------------------------------------
  // Assemble export scene
  // -------------------------------------------------------------------------
  const exportScene = new THREE.Group()
  exportScene.name = sanitizeFilename(avatarName)

  // Clone the skeleton scene root so we don't mutate the live scene
  const skeletonClone = skeletonScene.clone(true)
  // Remove helper/utility geometry (bone tubes, joint spheres, selection outlines)
  // that are only needed for interactive editing and must not appear in the export.
  stripHelperGeometry(skeletonClone)
  exportScene.add(skeletonClone)

  // Add bit meshes (cloned) parented under the skeleton clone
  for (const comp of formatted) {
    if (comp.id === 'skeleton') continue

    const clonedMesh = comp.mesh.clone()
    clonedMesh.name = comp.originalName

    // Try to parent to the correct bone in the cloned skeleton
    if (comp.boneName) {
      let targetBone: THREE.Object3D | null = null
      skeletonClone.traverse((obj) => {
        if (!targetBone && obj.name === comp.boneName) {
          targetBone = obj
        }
      })
      if (targetBone) {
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
        ...validation.warnings,
      ],
      errors: [],
      blob,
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
