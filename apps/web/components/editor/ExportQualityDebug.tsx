'use client'

/**
 * Export Quality A/B Debug Panel
 *
 * Full-screen overlay that sits inside the editor so it has access to the live
 * Three.js scene (skeleton, bone objects) and avatar store.
 *
 * Left panel  → "Editor Quality" — raw meshes collected from the live scene,
 *               no processing applied.  This is what the user sees in the editor.
 *
 * Right panel → "Download Quality" — the avatar exported via exportAvatar() and
 *               immediately parsed back with GLTFLoader, rendered in a fresh
 *               Three.js context.  This is what the user gets in the file.
 *
 * The metrics table below the panels shows per-mesh triangle/material/texture
 * diffs between the two sides so degrade is immediately quantifiable.
 *
 * Orbit controls are optionally synced between panels.
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { useAvatarStore } from '@/lib/avatarStore'
import { exportAvatar, downloadGLB, getSkeletonGLTFScene, type PipelineStepResult } from '@/lib/glbExport'
import { computeSkeletonQualityMetrics, type SkeletonDebugCapture, type SkeletonQualityMetrics } from '@/lib/skeletonDebug'
import SkeletonDebugTab from '@/components/editor/SkeletonDebugTab'
import { EXPORT_TARGETS } from '@/lib/exportTargets/index'
import { mergeProcessingOptions } from '@/lib/exportProcessingOptions'
import type { MeshCombiningMode } from '@/lib/exportProcessingOptions'
import { initMeshopt } from '@/lib/formatters/meshDecimator'
import type { ExportProcessingOptions } from '@/lib/exportProcessingOptions'
import type { PoseId } from '@/lib/skeletonPoser'
import { hydrateStoreAsync, deserializeAvatar } from '@/lib/avatarSerializer'
import { seekToFirstFrame, seekToTime, isPlaying as animIsPlaying, pauseAnimation, resumeAnimation } from '@/lib/animationManager'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface MeshStat {
  name: string
  triangles: number
  vertices: number
  textureDim: string   // e.g. "1024×1024" or "solid colour"
  materialName: string
}

interface SideStats {
  meshes: MeshStat[]
  totalTris: number
  totalVerts: number
  materialCount: number
  skinnedMeshCount: number
}

interface ComparisonResult {
  leftUrl: string
  rightUrl: string
  diffUrl: string
  /** 0–100 % of content pixels that match between the two images */
  similarity: number
  /** Fraction of total pixels that contain non-background content (0–100 %) */
  contentCoverage: number
  pass: boolean
  /** Quality-adjusted threshold used for this comparison (60–90 %) */
  threshold: number
}

/** Images must match at least this percent to be considered passing (full-quality baseline) */
const SIMILARITY_THRESHOLD = 90

/** Parse "WxH" textureDim strings and return the largest pixel area across all meshes. */
function maxTexturePx(stats: SideStats): number {
  let max = 0
  for (const mesh of stats.meshes) {
    const m = mesh.textureDim.match(/^(\d+)[×x](\d+)$/)
    if (m) max = Math.max(max, parseInt(m[1]) * parseInt(m[2]))
  }
  return max
}

/**
 * Derive a quality-adjusted pass threshold (60–90 %) based on actual data changes.
 *
 * Penalty budget = 30 pp → floor of 60 %.
 *   Vert penalty  (0–20 pp): proportional to vert reduction ratio.
 *   Texture penalty (0–10 pp): proportional to max-texture pixel-area reduction.
 *
 * When actual stats are unavailable, falls back to settings-based estimates.
 */
function computeQualityThreshold(
  decimEnabled: boolean,
  targetTris: number,
  atlasEnabled: boolean,
  atlasRes: number,
  liveStats: SideStats | null,
  exportedStats: SideStats | null,
): number {
  // Vert-count penalty (0–20 pp)
  let vertPenalty = 0
  if (liveStats && exportedStats && liveStats.totalVerts > 0) {
    const vertRatio = Math.min(exportedStats.totalVerts / liveStats.totalVerts, 1)
    vertPenalty = Math.round((1 - vertRatio) * 20)
  } else if (decimEnabled) {
    const estimatedRatio = Math.min(targetTris / 15_000, 1)
    vertPenalty = Math.round((1 - estimatedRatio) * 20)
  }

  // Texture-quality penalty (0–10 pp)
  let texPenalty = 0
  if (liveStats && exportedStats) {
    const livePx = maxTexturePx(liveStats)
    const exportedPx = maxTexturePx(exportedStats)
    if (livePx > 0 && exportedPx < livePx) {
      texPenalty = Math.round((1 - exportedPx / livePx) * 10)
    } else if (livePx > 0 && exportedPx === 0) {
      texPenalty = 10
    }
  } else if (atlasEnabled) {
    texPenalty = atlasRes >= 2048 ? 2 : atlasRes >= 1024 ? 5 : 10
  }

  return Math.max(60, SIMILARITY_THRESHOLD - vertPenalty - texPenalty)
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function triCount(geom: THREE.BufferGeometry): number {
  if (geom.index) return geom.index.count / 3
  return (geom.attributes.position?.count ?? 0) / 3
}

function texInfo(mat: THREE.Material | null): string {
  if (!mat) return 'none'
  const m = mat as THREE.MeshStandardMaterial
  if (m.map?.image) {
    const img = m.map.image as HTMLImageElement | ImageBitmap
    const w = (img as HTMLImageElement).naturalWidth ?? (img as ImageBitmap).width ?? 0
    const h = (img as HTMLImageElement).naturalHeight ?? (img as ImageBitmap).height ?? 0
    return w && h ? `${w}×${h}` : 'image?'
  }
  const c = (m as THREE.MeshStandardMaterial).color
  if (c) {
    return `rgb(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)})`
  }
  return 'unknown'
}

function collectStats(scene: THREE.Object3D): SideStats {
  const meshes: MeshStat[] = []
  const mats = new Set<string>()
  let skinnedCount = 0

  scene.traverse((obj) => {
    const m = obj as THREE.Mesh
    if (!m.isMesh) return
    const geom = m.geometry
    const tris = Math.round(triCount(geom))
    const verts = geom.attributes.position?.count ?? 0
    const rawMat = Array.isArray(m.material) ? m.material[0] : m.material
    const texDim = texInfo(rawMat as THREE.Material | null)
    const matArr = Array.isArray(m.material) ? m.material : [m.material]
    matArr.forEach((mt) => mt && mats.add(mt.uuid))
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) skinnedCount++
    meshes.push({
      name: m.name || '(unnamed)',
      triangles: tris,
      vertices: verts,
      textureDim: texDim,
      materialName: rawMat ? (rawMat.name || rawMat.type) : 'none',
    })
  })

  return {
    meshes,
    totalTris: meshes.reduce((s, m) => s + m.triangles, 0),
    totalVerts: meshes.reduce((s, m) => s + m.vertices, 0),
    materialCount: mats.size,
    skinnedMeshCount: skinnedCount,
  }
}

/**
 * Collect all visible, static bit meshes from the live R3F scene.
 *
 * Bits ARE parented to skeleton bone objects in the THREE.js hierarchy via
 * TransformableBit's useEffect (boneObject.add(groupRef.current)).  The bit
 * groups therefore live at: gltf.scene → Armature → Bone → bitGroup → meshes.
 * We traverse from skeletonScene.parent (= the R3F <group name="skeleton">)
 * which covers the full subtree including bits, then clone every non-helper,
 * non-skinned visible mesh, baking the current world transform so the clones
 * render at the correct positions in the isolated debug viewport.
 */
function collectLiveScene(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'LiveQuality'

  const skeletonScene = getSkeletonGLTFScene()
  // skeletonScene.parent is the R3F <group name="skeleton"> that wraps gltf.scene
  const r3fScene = skeletonScene?.parent
  if (!r3fScene) return root

  // Force-update all world matrices from the scene root down so that
  // matrixWorld on every mesh reflects the latest animated/posed state.
  // This is necessary because collectLiveScene() runs outside the R3F
  // useFrame render loop (triggered by a button click), and matrix worlds
  // set during bone re-parenting may not have propagated to leaf meshes yet.
  r3fScene.updateMatrixWorld(true)

  r3fScene.traverse((child) => {
    // Skip this node if it (or any ancestor) is invisible
    if (!child.visible) return
    const m = child as THREE.Mesh
    if (!m.isMesh) return
    if ((m as unknown as THREE.SkinnedMesh).isSkinnedMesh) return
    // Skip all editor helper overlays
    if (m.userData.isBoneHelper) return
    if (m.userData.isBoneHandle) return
    if (m.userData.isSelectionOutline) return
    const clone = new THREE.Mesh(m.geometry, m.material)
    clone.name = m.name
    clone.matrixAutoUpdate = false
    clone.matrix.copy(m.matrixWorld)
    clone.matrixWorld.copy(m.matrixWorld)
    clone.matrixWorldNeedsUpdate = false
    root.add(clone)
  })

  return root
}

// ---------------------------------------------------------------------------
// Procedural UV checker
// ---------------------------------------------------------------------------
function makeUVChecker(size = 512): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const tiles = 8
  const ts = size / tiles
  for (let x = 0; x < tiles; x++) {
    for (let y = 0; y < tiles; y++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#e06000' : '#602090'
      ctx.fillRect(x * ts, y * ts, ts, ts)
      if ((x + y) % 2 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.7)'
        ctx.font = `${ts * 0.28}px monospace`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(`${x},${y}`, x * ts + ts / 2, y * ts + ts / 2)
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

// ---------------------------------------------------------------------------
// Content-aware image comparison
// ---------------------------------------------------------------------------

/**
 * Compare two rendered snapshots by only examining "content" pixels —
 * those that differ from the Three.js background colour in at least one image.
 * This prevents the large matching dark background from masking real differences.
 *
 * Background colour = THREE scene bg 0x141420, but we use a generous threshold
 * so sRGB gamma / anti-aliasing noise is absorbed.
 *
 * Returns the percentage of content pixels that closely agree between the two
 * images, ranging from 0 (nothing matches) to 100 (pixel-perfect).
 */
async function doImageComparison(
  url1: string,
  url2: string,
  threshold: number
): Promise<ComparisonResult> {
  const SIZE = 512  // Higher resolution diff canvas for better delta detection

  // THREE scene background: new THREE.Color(0x141420)
  // In linear → sRGB the rendered value is very close to these raw byte values.
  const BG_R = 0x14, BG_G = 0x14, BG_B = 0x20
  /** A pixel is considered "background" if its distance from BG is below this */
  const CONTENT_DIST = 30
  /** Two content pixels are considered "matching" if their channel-sum diff ≤ this */
  const MATCH_DIST = 30

  const loadImg = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = src
    })

  const [img1, img2] = await Promise.all([loadImg(url1), loadImg(url2)])

  const c1 = document.createElement('canvas')
  const c2 = document.createElement('canvas')
  const cd = document.createElement('canvas')
  c1.width = c2.width = cd.width = SIZE
  c1.height = c2.height = cd.height = SIZE

  const ctx1 = c1.getContext('2d')!
  const ctx2 = c2.getContext('2d')!
  const ctxd = cd.getContext('2d')!

  ctx1.drawImage(img1, 0, 0, SIZE, SIZE)
  ctx2.drawImage(img2, 0, 0, SIZE, SIZE)

  const d1 = ctx1.getImageData(0, 0, SIZE, SIZE).data
  const d2 = ctx2.getImageData(0, 0, SIZE, SIZE).data
  const diffImg = ctxd.createImageData(SIZE, SIZE)

  const isBg = (i: number, d: Uint8ClampedArray) =>
    Math.abs(d[i] - BG_R) + Math.abs(d[i + 1] - BG_G) + Math.abs(d[i + 2] - BG_B) < CONTENT_DIST

  let contentPixels = 0
  let matchingContent = 0
  const nPixels = SIZE * SIZE

  for (let i = 0; i < d1.length; i += 4) {
    const bg1 = isBg(i, d1)
    const bg2 = isBg(i, d2)

    if (bg1 && bg2) {
      // Both background — render as dark dimmed colour in diff image, skip score
      diffImg.data[i] = 10
      diffImg.data[i + 1] = 10
      diffImg.data[i + 2] = 18
      diffImg.data[i + 3] = 255
      continue
    }

    contentPixels++

    const dr = Math.abs(d1[i] - d2[i])
    const dg = Math.abs(d1[i + 1] - d2[i + 1])
    const db = Math.abs(d1[i + 2] - d2[i + 2])
    const totalDelta = dr + dg + db

    if (totalDelta <= MATCH_DIST) {
      matchingContent++
      // Matching content → teal/green in diff image
      diffImg.data[i] = 20
      diffImg.data[i + 1] = 180
      diffImg.data[i + 2] = 100
      diffImg.data[i + 3] = 255
    } else {
      // Mismatching content → warm red/orange, intensity proportional to difference
      const heat = Math.min(255, totalDelta)
      diffImg.data[i] = heat
      diffImg.data[i + 1] = Math.max(0, 80 - heat / 2)
      diffImg.data[i + 2] = 0
      diffImg.data[i + 3] = 255
    }
  }
  ctxd.putImageData(diffImg, 0, 0)

  // If neither image has any content (both empty) treat as trivial pass but
  // call it 100% with a note in contentCoverage = 0.
  const similarity = contentPixels === 0 ? 100 : 100 * (matchingContent / contentPixels)
  const contentCoverage = (contentPixels / nPixels) * 100

  return {
    leftUrl: url1,
    rightUrl: url2,
    diffUrl: cd.toDataURL('image/png'),
    similarity,
    contentCoverage,
    pass: similarity >= threshold,
    threshold,
  }
}

// ---------------------------------------------------------------------------
// StepComparison type
// ---------------------------------------------------------------------------

interface StepComparison {
  /** Index into pipelineSteps[], or -1 for Final GLB */
  stepIdx: number
  /** 0–100 % similarity vs live scene */
  similarity: number
}

// ---------------------------------------------------------------------------
// Texture thumbnails — per-mesh material maps extracted after export
// ---------------------------------------------------------------------------

interface TextureThumbnail {
  meshName: string
  diffuse?: string   // data URL (albedo / base colour)
  normal?: string    // data URL (normal map)
  emissive?: string  // data URL (emissive)
  orm?: string       // data URL (packed ORM — roughness map slot)
}

// ---------------------------------------------------------------------------
// Combinatorial test matrix — types and config
// ---------------------------------------------------------------------------

/** One row in the combo sweep results table. */
interface ComboTestResult {
  id: string
  targetId: string
  targetLabel: string
  format: 'glb' | 'fbx' | 'usdz'
  meshCombine: MeshCombiningMode
  decimEnabled: boolean
  targetTriangles: number           // -1 = target default; 0 = off
  atlasEnabled: boolean
  atlasResolution: 512 | 1024 | 2048 | 4096
  status: 'pending' | 'running' | 'pass' | 'fail'
  error?: string
  sizeKb?: number
  /** Data URL — rendered snapshot of the exported / last-pipeline-step scene */
  snapshot?: string
  /** 0–100 % similarity vs editor goal snapshot */
  similarity?: number
  /** Data URL — pixel diff overlay of goal vs export */
  diffUrl?: string
}

/** Pre-set decimation level for the matrix config. */
interface DecimPreset {
  label: string
  triangles: number   // 0 = decimation off
  enabled: boolean
}

/** Configures which combinations the sweep runner tests. */
interface ComboMatrixConfig {
  /** Enable/disable each export target */
  targets: Record<string, boolean>
  /** Enable/disable each format */
  formats: { glb: boolean; fbx: boolean; usdz: boolean }
  /** Enable/disable each mesh combine mode */
  combine: { full: boolean; 'per-material': boolean; 'per-bit': boolean }
  /** Decimation presets to include in the sweep */
  decimPresets: DecimPreset[]
  /** Atlas resolution presets to include (0 = atlasing disabled) */
  atlasPresets: Array<{ label: string; resolution: 512 | 1024 | 2048 | 4096; enabled: boolean }>
  /** Whether to include an "atlasing off" column */
  atlasOff: boolean
}

const DEFAULT_COMBO_MATRIX: ComboMatrixConfig = {
  targets: { generic: true, 'vrchat-pc': true, 'vrchat-quest': true, 'vrchat-quest-parented': false },
  formats: { glb: true, fbx: true, usdz: false },
  combine: { full: true, 'per-material': true, 'per-bit': true },
  decimPresets: [
    { label: 'off',  triangles: 0,     enabled: true  },
    { label: '20k',  triangles: 20000, enabled: true  },
    { label: '10k',  triangles: 10000, enabled: true  },
    { label: '5k',   triangles: 5000,  enabled: false },
  ],
  atlasPresets: [
    { label: '512',  resolution: 512,  enabled: true  },
    { label: '1024', resolution: 1024, enabled: true  },
    { label: '2048', resolution: 2048, enabled: false },
  ],
  atlasOff: true,
}

/** Build the flat list of combinations from a matrix config. */
function buildComboTests(cfg: ComboMatrixConfig): Omit<ComboTestResult, 'status' | 'id'>[] {
  const out: Omit<ComboTestResult, 'status' | 'id'>[] = []
  const enabledTargets = EXPORT_TARGETS.filter((t) => cfg.targets[t.id])
  const enabledFormats = (['glb', 'fbx', 'usdz'] as const).filter((f) => cfg.formats[f])
  const enabledCombine = (['full', 'per-material', 'per-bit'] as const).filter((c) => cfg.combine[c])

  for (const target of enabledTargets) {
    for (const fmt of enabledFormats) {
      // Skip format if not supported by this target
      if (target.supportedFormats && !target.supportedFormats.includes(fmt)) continue
      for (const combine of enabledCombine) {
        // Decimate sweep
        for (const decim of cfg.decimPresets) {
          if (!decim.enabled) continue
          // Atlas sweep
          if (cfg.atlasOff) {
            out.push({
              targetId: target.id, targetLabel: target.label, format: fmt,
              meshCombine: combine,
              decimEnabled: decim.triangles > 0, targetTriangles: decim.triangles > 0 ? decim.triangles : -1,
              atlasEnabled: false, atlasResolution: 512,
            })
          }
          for (const atlas of cfg.atlasPresets) {
            if (!atlas.enabled) continue
            // 'full' combine without atlasing is fine; atlasing mandatory for full+multi-material
            out.push({
              targetId: target.id, targetLabel: target.label, format: fmt,
              meshCombine: combine,
              decimEnabled: decim.triangles > 0, targetTriangles: decim.triangles > 0 ? decim.triangles : -1,
              atlasEnabled: true, atlasResolution: atlas.resolution,
            })
          }
        }
      }
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Texture thumbnail extractor — pull data URLs from mesh materials
// ---------------------------------------------------------------------------

function extractTextureThumbnailsFromScene(scene: THREE.Object3D): TextureThumbnail[] {
  const result: TextureThumbnail[] = []
  scene.traverse((obj) => {
    const m = obj as THREE.SkinnedMesh
    if (!m.isMesh) return
    const rawMat = Array.isArray(m.material) ? m.material[0] : m.material
    if (!rawMat) return
    const std = rawMat as THREE.MeshStandardMaterial

    const toDataUrl = (tex: THREE.Texture | null | undefined): string | undefined => {
      if (!tex?.image) return undefined
      const img = tex.image
      if (typeof HTMLCanvasElement !== 'undefined' && img instanceof HTMLCanvasElement) {
        return img.toDataURL('image/png')
      }
      const c = document.createElement('canvas')
      if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
        c.width = img.naturalWidth || img.width
        c.height = img.naturalHeight || img.height
        c.getContext('2d')?.drawImage(img, 0, 0)
      } else if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
        c.width = img.width; c.height = img.height
        c.getContext('2d')?.drawImage(img, 0, 0)
      } else if (typeof OffscreenCanvas !== 'undefined' && img instanceof OffscreenCanvas) {
        c.width = img.width; c.height = img.height
        c.getContext('2d')?.drawImage(img as unknown as CanvasImageSource, 0, 0)
      } else {
        return undefined
      }
      return c.toDataURL('image/png')
    }

    result.push({
      meshName: m.name || '(unnamed)',
      diffuse:  toDataUrl(std.map),
      normal:   toDataUrl(std.normalMap),
      emissive: toDataUrl(std.emissiveMap),
      orm:      toDataUrl(std.roughnessMap ?? std.metalnessMap),
    })
  })
  return result
}

// ---------------------------------------------------------------------------
// Offscreen scene snapshot — for auto degradation comparisons
// ---------------------------------------------------------------------------

/**
 * Render `scene` into an offscreen 512×512 canvas with the same lighting and
 * background as the visible panels, fit the camera to the scene bounding box,
 * and return a PNG data URL.  The renderer and controls are immediately disposed.
 */
function captureSceneSnapshot(scene: THREE.Object3D, size = 512): string {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(size, size, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const threeScene = new THREE.Scene()
  threeScene.background = new THREE.Color(0x141420)

  const ambient = new THREE.AmbientLight(0xffffff, 0.5)
  const dir = new THREE.DirectionalLight(0xffffff, 1.3)
  dir.position.set(2, 4, 3)
  const dir2 = new THREE.DirectionalLight(0x8888ff, 0.4)
  dir2.position.set(-2, 1, -2)
  threeScene.add(ambient, dir, dir2)

  const camera = new THREE.PerspectiveCamera(48, 1, 0.001, 200)
  camera.position.set(0, 1, 2)

  // Save the scene's current parent so we can restore it after the snapshot.
  // THREE.Object3D.add() always removes the object from its existing parent first,
  // so without this restore the live scene would be stolen from the left viewport
  // and go blank after captureSceneSnapshot(live) returns.
  const originalParent = scene.parent

  threeScene.add(scene)
  scene.updateMatrixWorld(true)

  // Hide meshes with NaN positions before rendering to prevent Three.js from
  // logging "computeBoundingSphere: Computed radius is NaN" during the render
  // call.  We check via getX/getY/getZ rather than .array directly because
  // InterleavedBufferAttribute.getX() reads at the correct stride offset while
  // .array returns the full interleaved buffer where position values are
  // interleaved with other attribute components.
  const hiddenMeshes: THREE.Object3D[] = []
  scene.traverse((obj) => {
    const m = obj as THREE.Mesh
    if (!m.isMesh || !m.geometry) return
    const pos = m.geometry.attributes.position as THREE.BufferAttribute | undefined
    if (!pos) return
    const count = pos.count
    for (let i = 0; i < count; i++) {
      if (isNaN(pos.getX(i)) || isNaN(pos.getY(i)) || isNaN(pos.getZ(i))) {
        m.visible = false
        hiddenMeshes.push(m)
        // Pre-fill a valid bounding sphere so Three.js skips recomputation
        // during the render pass and never reaches the console.error inside
        // computeBoundingSphere().
        m.geometry.boundingSphere = new THREE.Sphere()
        break
      }
    }
  })

  const box = new THREE.Box3().setFromObject(scene, true)
  if (!box.isEmpty()) {
    const center = box.getCenter(new THREE.Vector3())
    const size3 = box.getSize(new THREE.Vector3())
    const diag = size3.length()
    camera.position.set(center.x, center.y + diag * 0.2, center.z + diag * 1.1)
    camera.lookAt(center)
    camera.updateMatrixWorld()
  }

  renderer.render(threeScene, camera)
  const dataUrl = canvas.toDataURL('image/png')

  // Restore visibility of any meshes hidden for NaN-position guard above.
  for (const m of hiddenMeshes) m.visible = true

  // Detach from local threeScene, then re-attach to original parent if any.
  threeScene.remove(scene)
  if (originalParent) {
    originalParent.add(scene)
  }
  renderer.forceContextLoss()
  renderer.dispose()

  return dataUrl
}

// ---------------------------------------------------------------------------
// Three.js scene renderer hook
// ---------------------------------------------------------------------------

type DisplayMode = 'textured' | 'wireframe' | 'uv-checker'

function useThreeRenderer(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  scene: THREE.Object3D | null,
  displayMode: DisplayMode,
  uvChecker: THREE.Texture | null,
  syncRef: React.MutableRefObject<OrbitControls | null>,
  /** If set, this renderer's camera mirrors the master's camera every frame (right panel follows left) */
  masterRef?: React.MutableRefObject<OrbitControls | null>,
  /** Populated with a function that renders a frame and returns a PNG data URL */
  captureRef?: React.MutableRefObject<(() => string | null) | null>
): React.MutableRefObject<OrbitControls | null> {
  const controlsRef = useRef<OrbitControls | null>(null)
  const rafRef = useRef(0)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !scene) return

    if (rendererRef.current) {
      rendererRef.current.dispose()
      cancelAnimationFrame(rafRef.current)
    }

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    rendererRef.current = renderer

    const threeScene = new THREE.Scene()
    threeScene.background = new THREE.Color(0x141420)

    const ambient = new THREE.AmbientLight(0xffffff, 0.5)
    const dir = new THREE.DirectionalLight(0xffffff, 1.3)
    dir.position.set(2, 4, 3)
    const dir2 = new THREE.DirectionalLight(0x8888ff, 0.4)
    dir2.position.set(-2, 1, -2)
    threeScene.add(ambient, dir, dir2)

    const grid = new THREE.GridHelper(3, 12, 0x334455, 0x223344)
    threeScene.add(grid)

    const camera = new THREE.PerspectiveCamera(48, canvas.clientWidth / canvas.clientHeight, 0.001, 200)
    camera.position.set(0, 1, 2)

    const controls = new OrbitControls(camera, canvas)
    controls.target.set(0, 0.9, 0)
    controls.enableDamping = true
    controls.dampingFactor = 0.07

    // Sync position from partner panel if available
    if (syncRef.current) {
      camera.position.copy(syncRef.current.object.position)
      controls.target.copy(syncRef.current.target)
    }
    controls.update()
    controlsRef.current = controls

    // Add scene directly — this preserves SkinnedMesh + skeleton so skinned
    // meshes in the exported GLB render correctly.
    // Apply display-mode material overrides by traversal; restore on cleanup.
    const checkerMat = uvChecker ? new THREE.MeshLambertMaterial({ map: uvChecker }) : null
    const wireMat = new THREE.MeshBasicMaterial({ color: 0x00ddff, wireframe: true })
    type MeshMat = THREE.Material | THREE.Material[]
    const originalMaterials = new Map<THREE.Mesh, MeshMat>()
    scene.traverse((obj) => {
      const m = obj as THREE.Mesh
      if (!m.isMesh) return
      if (displayMode === 'wireframe') {
        originalMaterials.set(m, m.material)
        m.material = wireMat
      } else if (displayMode === 'uv-checker' && checkerMat) {
        originalMaterials.set(m, m.material)
        m.material = checkerMat
      }
    })
    threeScene.add(scene)
    scene.updateMatrixWorld(true)

    // Camera fit strategy:
    // - Right panel (masterRef set):  mirror the left panel's camera immediately to avoid
    //   box-fit blowout caused by deeply nested hierarchies with large scale factors
    //   (e.g. generic GLB where bit meshes sit under an Armature at 0.01 scale).
    // - Left panel (no masterRef):    fit to scene bounding box as usual.
    if (masterRef?.current) {
      // Right panel — sync to master camera right away
      camera.position.copy(masterRef.current.object.position)
      camera.quaternion.copy(masterRef.current.object.quaternion)
      camera.updateMatrixWorld()
      controls.target.copy(masterRef.current.target)
      controls.update()
    } else {
      // Left panel — fit to scene content
      const box = new THREE.Box3().setFromObject(scene, true)
      if (!box.isEmpty()) {
        const center = box.getCenter(new THREE.Vector3())
        const size = box.getSize(new THREE.Vector3())
        const diag = size.length()
        // Warn if the bounding box is suspiciously large (possible scale issue)
        if (diag > 20) {
          console.warn('[ExportQualityDebug] Scene bounding box is very large (' + diag.toFixed(1) + 'm). Possible scale mismatch in export.')
        }
        camera.position.set(center.x, center.y + diag * 0.2, center.z + diag * 1.1)
        controls.target.copy(center)
        controls.update()
      }
    }

    // Expose a capture function so the parent can snapshot this renderer
    if (captureRef) {
      captureRef.current = () => {
        renderer.render(threeScene, camera)
        return canvas.toDataURL('image/png')
      }
    }

    const animate = () => {
      rafRef.current = requestAnimationFrame(animate)
      if (masterRef?.current) {
        // Follow master camera — mirror position + orientation every frame
        const mc = masterRef.current.object as THREE.PerspectiveCamera
        camera.position.copy(mc.position)
        camera.quaternion.copy(mc.quaternion)
        camera.updateMatrixWorld()
        controls.target.copy(masterRef.current.target)
      } else {
        controls.update()
      }
      renderer.render(threeScene, camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(rafRef.current)
      if (captureRef) captureRef.current = null
      controls.dispose()
      renderer.dispose()
      // Restore original materials so the scene objects can be reused
      originalMaterials.forEach((mat, mesh) => { mesh.material = mat as THREE.Material })
      wireMat.dispose()
      checkerMat?.dispose()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasRef, scene, displayMode, uvChecker])

  return controlsRef
}

// ---------------------------------------------------------------------------
// Individual viewport panel
// ---------------------------------------------------------------------------

interface ViewportPanelProps {
  label: string
  badge?: string
  badgeColor?: string
  scene: THREE.Object3D | null
  stats: SideStats | null
  loading: boolean
  error?: string
  /** Called when the user clicks the "Download GLB" escape-hatch button. Only rendered when provided. */
  onDownload?: () => void
  displayMode: DisplayMode
  uvChecker: THREE.Texture | null
  syncRef: React.MutableRefObject<OrbitControls | null>
  masterRef?: React.MutableRefObject<OrbitControls | null>
  captureRef?: React.MutableRefObject<(() => string | null) | null>
}

function ViewportPanel({ label, badge, badgeColor = 'bg-gray-700', scene, stats, loading, error, onDownload, displayMode, uvChecker, syncRef, masterRef, captureRef }: ViewportPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const controlsRef = useThreeRenderer(canvasRef, scene, displayMode, uvChecker, syncRef, masterRef, captureRef)

  // expose controls so partner can sync
  useEffect(() => {
    syncRef.current = controlsRef.current
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlsRef.current])

  return (
    <div className="flex flex-col bg-gray-900 border border-gray-800 rounded-xl overflow-hidden min-w-0">
      {/* Header strip */}
      <div className="flex items-center gap-2 px-3 py-2 bg-gray-850 border-b border-gray-800">
        <span className="font-semibold text-white text-sm">{label}</span>
        {badge && (
          <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${badgeColor}`}>{badge}</span>
        )}
        <div className="ml-auto flex items-center gap-2">
          {stats && (
            <span className="text-xs font-mono text-gray-400">
              {stats.totalTris.toLocaleString()} tris · {stats.meshes.length} mesh{stats.meshes.length !== 1 ? 'es' : ''} · {stats.materialCount} mat
            </span>
          )}
          {onDownload && (
            <button
              onClick={onDownload}
              title="Download the raw GLB blob from the export pipeline"
              className="text-[10px] px-2 py-0.5 rounded bg-gray-700 hover:bg-gray-600 text-gray-300 transition-colors font-mono"
            >
              ⬇ GLB
            </button>
          )}
        </div>
      </div>

      {/* Canvas area */}
      <div className="relative bg-gray-950" style={{ height: '380px' }}>
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center text-gray-400 text-sm animate-pulse z-10 bg-gray-950/80">
            Processing…
          </div>
        )}
        {!!error && !loading && (
          <div className="absolute inset-0 flex items-center justify-center text-red-400 text-xs px-4 text-center z-10">
            {error || 'Unknown export error'}
          </div>
        )}
        {!scene && !loading && !error && (
          <div className="absolute inset-0 flex items-center justify-center text-gray-600 text-sm">
            Run analysis to populate
          </div>
        )}
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          style={{ visibility: scene ? 'visible' : 'hidden' }}
        />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Diff metrics table
// ---------------------------------------------------------------------------

interface DiffTableProps {
  liveStats: SideStats
  exportedStats: SideStats
}

function DiffTable({ liveStats, exportedStats }: DiffTableProps) {
  const triDelta = exportedStats.totalTris - liveStats.totalTris
  const triPct = liveStats.totalTris > 0 ? (triDelta / liveStats.totalTris) * 100 : 0

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
      <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Quality Diff</h3>
      {/* Summary row */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        {[
          { label: 'Editor tris', value: liveStats.totalTris.toLocaleString(), color: 'text-green-400' },
          { label: 'Download tris', value: exportedStats.totalTris.toLocaleString(), color: triDelta > 0 ? 'text-red-400' : 'text-amber-400' },
          {
            label: 'Change',
            value: `${triDelta > 0 ? '+' : ''}${triPct.toFixed(1)}%`,
            note: `${Math.abs(triDelta).toLocaleString()} tris`,
            color: triDelta < 0 ? 'text-amber-400' : triDelta === 0 ? 'text-gray-400' : 'text-red-400',
          },
        ].map(({ label, value, note, color }) => (
          <div key={label} className="bg-gray-800 rounded-lg px-3 py-2">
            <div className="text-xs text-gray-500 mb-0.5">{label}</div>
            <div className={`text-lg font-mono font-bold ${color}`}>{value}</div>
            {note && <div className="text-xs text-gray-500">{note}</div>}
          </div>
        ))}
      </div>

      {/* Material / skinned mesh rows */}
      <div className="grid grid-cols-2 gap-2 mb-4 text-xs">
        <div className="flex justify-between bg-gray-800 rounded px-3 py-1.5">
          <span className="text-gray-400">Materials</span>
          <span className="font-mono">
            <span className="text-green-400">{liveStats.materialCount}</span>
            {' → '}
            <span className={exportedStats.materialCount !== liveStats.materialCount ? 'text-amber-400' : 'text-gray-300'}>
              {exportedStats.materialCount}
            </span>
          </span>
        </div>
        <div className="flex justify-between bg-gray-800 rounded px-3 py-1.5">
          <span className="text-gray-400">Skinned meshes</span>
          <span className="font-mono">
            <span className="text-green-400">{liveStats.skinnedMeshCount}</span>
            {' → '}
            <span className="text-gray-300">{exportedStats.skinnedMeshCount}</span>
          </span>
        </div>
      </div>

      {/* Per-mesh table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs font-mono border-collapse">
          <thead>
            <tr className="text-gray-500">
              <th className="text-left pb-1 pr-3">Mesh (live)</th>
              <th className="text-right pb-1 px-2">Tris (live)</th>
              <th className="text-left pb-1 px-2">Texture (live)</th>
              <th className="text-left pb-1 px-3 border-l border-gray-700">Mesh (export)</th>
              <th className="text-right pb-1 px-2">Tris (export)</th>
              <th className="text-left pb-1 px-2">Texture (export)</th>
              <th className="text-right pb-1">Δ%</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.max(liveStats.meshes.length, exportedStats.meshes.length) }).map((_, i) => {
              const live = liveStats.meshes[i]
              const exp = exportedStats.meshes[i]
              const delta = live && exp ? ((exp.triangles - live.triangles) / (live.triangles || 1)) * 100 : null
              return (
                <tr key={i} className="border-t border-gray-800 hover:bg-gray-800/40">
                  <td className="py-1 pr-3 text-gray-300 truncate max-w-[120px]" title={live?.name}>
                    {live?.name ?? '—'}
                  </td>
                  <td className="py-1 px-2 text-right text-green-300">
                    {live?.triangles.toLocaleString() ?? '—'}
                  </td>
                  <td className="py-1 px-2 text-gray-400 truncate max-w-[90px]" title={live?.textureDim}>
                    {live?.textureDim ?? '—'}
                  </td>
                  <td className="py-1 px-3 text-gray-300 truncate max-w-[120px] border-l border-gray-700" title={exp?.name}>
                    {exp?.name ?? '—'}
                  </td>
                  <td className="py-1 px-2 text-right text-amber-300">
                    {exp?.triangles.toLocaleString() ?? '—'}
                  </td>
                  <td className="py-1 px-2 text-gray-400 truncate max-w-[90px]" title={exp?.textureDim}>
                    {exp?.textureDim ?? '—'}
                  </td>
                  <td className={`py-1 text-right ${delta === null ? 'text-gray-600' : delta < 0 ? 'text-amber-400' : delta === 0 ? 'text-gray-500' : 'text-red-400'}`}>
                    {delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta.toFixed(0)}%`}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Pipeline Degradation table
// ---------------------------------------------------------------------------

interface PipelineDegradationTableProps {
  steps: PipelineStepResult[]
  stepComparisons: StepComparison[]
  exportedStats: SideStats | null
  selectedStepIdx: number
  onSelectStep: (idx: number) => void
}

function PipelineDegradationTable({
  steps,
  stepComparisons,
  exportedStats,
  selectedStepIdx,
  onSelectStep,
}: PipelineDegradationTableProps) {
  const compMap = new Map<number, number>()
  for (const c of stepComparisons) compMap.set(c.stepIdx, c.similarity)

  const similarityBarColor = (pct: number) => {
    if (pct >= 85) return 'bg-green-500'
    if (pct >= 70) return 'bg-amber-500'
    return 'bg-red-500'
  }

  const rows: Array<{
    idx: number
    label: string
    triCount: number
    meshCount: number
    materialCount: number
    skinnedMeshCount: number
    star?: boolean
  }> = steps.map((step, i) => ({
    idx: i,
    label: step.label,
    triCount: step.triCount,
    meshCount: step.meshCount,
    materialCount: step.materialCount,
    skinnedMeshCount: step.skinnedMeshCount,
  }))

  // Final GLB row
  rows.push({
    idx: -1,
    label: 'Final GLB',
    triCount: exportedStats?.totalTris ?? 0,
    meshCount: exportedStats?.meshes.length ?? 0,
    materialCount: exportedStats?.materialCount ?? 0,
    skinnedMeshCount: exportedStats?.skinnedMeshCount ?? 0,
    star: true,
  })

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Pipeline Degradation</h3>
        <span className="text-xs text-gray-600 ml-auto">vs live</span>
      </div>
      <div className="space-y-0.5">
        {rows.map((row) => {
          const sim = compMap.get(row.idx)
          const isSelected = selectedStepIdx === row.idx
          return (
            <button
              key={row.idx}
              onClick={() => onSelectStep(row.idx)}
              className={`w-full flex items-center gap-2 px-3 py-1.5 rounded text-xs font-mono transition-colors hover:bg-gray-800 text-left ${
                isSelected ? 'border-l-2 border-blue-500 bg-gray-800/60' : 'border-l-2 border-transparent'
              }`}
            >
              <span className="w-36 shrink-0 text-gray-200 truncate">
                {row.star ? '★ ' : ''}{row.label}
              </span>
              <span className="w-16 text-right text-gray-400 shrink-0">
                {row.triCount.toLocaleString()}t
              </span>
              <span className="w-8 text-right text-gray-500 shrink-0">
                {row.materialCount}m
              </span>
              <span className="w-14 text-right text-gray-500 shrink-0">
                {row.skinnedMeshCount} skin
              </span>
              {sim !== undefined ? (
                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                  <div className="flex-1 h-1.5 bg-gray-700 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${similarityBarColor(sim)}`}
                      style={{ width: `${Math.max(0, Math.min(100, sim))}%` }}
                    />
                  </div>
                  <span className={`w-12 text-right shrink-0 ${
                    sim >= 85 ? 'text-green-400' : sim >= 70 ? 'text-amber-400' : 'text-red-400'
                  }`}>
                    {sim.toFixed(1)}%
                  </span>
                </div>
              ) : (
                <span className="flex-1 text-gray-600 text-right">—</span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main overlay component
// ---------------------------------------------------------------------------

interface ExportQualityDebugProps {
  onClose: () => void
}

export default function ExportQualityDebug({ onClose }: ExportQualityDebugProps) {
  const placedBits = useAvatarStore((s) => s.placedBits)
  const avatarName = useAvatarStore((s) => s.avatarName)
  const placedBitsRef = useRef(placedBits)
  useEffect(() => { placedBitsRef.current = placedBits }, [placedBits])
  const avatarNameRef = useRef(avatarName)
  useEffect(() => { avatarNameRef.current = avatarName }, [avatarName])

  const [displayMode, setDisplayMode] = useState<DisplayMode>('textured')
  const [uvChecker, setUVChecker] = useState<THREE.Texture | null>(null)

  // Export settings (mirrors ExportAvatarModal)
  const [format, setFormat] = useState<'glb' | 'fbx' | 'usdz'>('glb')
  const [targetId, setTargetId] = useState('generic')
  const [poseId, setPoseId] = useState<PoseId | undefined>(undefined)
  const [decimEnabled, setDecimEnabled] = useState(false)
  const [targetTris, setTargetTris] = useState(10000)
  const [atlasEnabled, setAtlasEnabled] = useState(false)
  const [atlasRes, setAtlasRes] = useState<512 | 1024 | 2048 | 4096>(1024)

  // Avatar-by-ID loader
  const [loadAvatarIdInput, setLoadAvatarIdInput] = useState('')
  const [isLoadingAvatar, setIsLoadingAvatar] = useState(false)
  const [loadAvatarError, setLoadAvatarError] = useState<string | null>(null)

  // Texture thumbnails + combo test
  const [textureThumbnails, setTextureThumbnails] = useState<TextureThumbnail[]>([])
  const [comboResults, setComboResults] = useState<ComboTestResult[]>([])
  const [isRunningCombos, setIsRunningCombos] = useState(false)
  const [comboMatrixConfig, setComboMatrixConfig] = useState<ComboMatrixConfig>(DEFAULT_COMBO_MATRIX)
  const [showMatrixConfig, setShowMatrixConfig] = useState(false)
  /** Goal snapshot captured from the live scene at the start of each combo run */
  const [goalCapture, setGoalCapture] = useState<string | null>(null)

  // Side states
  const [liveScene, setLiveScene] = useState<THREE.Object3D | null>(null)
  const [exportedScene, setExportedScene] = useState<THREE.Object3D | null>(null)
  const [liveStats, setLiveStats] = useState<SideStats | null>(null)
  const [exportedStats, setExportedStats] = useState<SideStats | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [exportError, setExportError] = useState<string | undefined>()
  // Blob stored after a successful export so the Download GLB escape-hatch button works
  // even when GLTFLoader.parse fails to render the scene visually.
  const [exportBlob, setExportBlob] = useState<Blob | null>(null)
  // Pipeline step previews (Direct Three.js scenes — no GLTF round-trip)
  const [pipelineSteps, setPipelineSteps] = useState<PipelineStepResult[]>([])
  // -1 = show final exported GLB (round-trip), 0+ = show pipeline step preview
  const [selectedStepIdx, setSelectedStepIdx] = useState(-1)
  // Auto-run similarity comparisons (live vs each step + final GLB) populated after runAnalysis
  const [stepComparisons, setStepComparisons] = useState<StepComparison[]>([])
  const [log, setLog] = useState<string[]>([])
  const [activeTab, setActiveTab] = useState<'quality' | 'skeleton'>('quality')
  const [debugFormat, setDebugFormat] = useState<'glb' | 'fbx'>('glb')
  const [skeletonDebugGlb, setSkeletonDebugGlb] = useState<SkeletonDebugCapture | null>(null)
  const [skeletonDebugFbx, setSkeletonDebugFbx] = useState<SkeletonDebugCapture | null>(null)
  const [skeletonMetricsGlb, setSkeletonMetricsGlb] = useState<SkeletonQualityMetrics | null>(null)
  const [skeletonMetricsFbx, setSkeletonMetricsFbx] = useState<SkeletonQualityMetrics | null>(null)

  // Active skeleton data — follows the format toggle
  const activeSkeletonDebug = debugFormat === 'glb' ? skeletonDebugGlb : skeletonDebugFbx
  const activeSkeletonMetrics = debugFormat === 'glb' ? skeletonMetricsGlb : skeletonMetricsFbx
  const hasSkeletonData = !!(skeletonDebugGlb || skeletonDebugFbx)

  const addLog = useCallback((msg: string) => {
    setLog((prev) => [...prev.slice(-79), `[${new Date().toTimeString().slice(0, 8)}] ${msg}`])
  }, [])

  useEffect(() => {
    setUVChecker(makeUVChecker())
    initMeshopt().then(() => addLog('meshoptimizer ready')).catch(() => null)
  }, [addLog])

  // -- camera sync refs: right panel starts synced to left --
  const leftControlsRef = useRef<OrbitControls | null>(null)
  const rightControlsRef = useRef<OrbitControls | null>(null)
  // -- snapshot capture refs --
  const leftCaptureRef = useRef<(() => string | null) | null>(null)
  const rightCaptureRef = useRef<(() => string | null) | null>(null)
  // -- comparison state --
  const [comparison, setComparison] = useState<ComparisonResult | null>(null)
  const [isComparing, setIsComparing] = useState(false)

  // Reset export target defaults (including format) when targetId changes
  useEffect(() => {
    const t = EXPORT_TARGETS.find((t) => t.id === targetId)
    if (!t) return
    setDecimEnabled(t.defaultProcessing.decimation.enabled)
    setTargetTris(t.defaultProcessing.decimation.targetTriangles > 0
      ? t.defaultProcessing.decimation.targetTriangles
      : t.limits.triangles)
    setAtlasEnabled(t.defaultProcessing.atlasing.enabled)
    setAtlasRes(t.defaultProcessing.atlasing.resolution)
    setFormat(t.defaultFormat ?? 'glb')
  }, [targetId])

  const runAnalysis = useCallback(async (poseOverride?: PoseId, formatOverride?: 'glb' | 'fbx' | 'usdz') => {
    const effectivePoseId = poseOverride ?? poseId
    const effectiveFormat = formatOverride ?? format
    setIsRunning(true)
    setLiveScene(null)
    setExportedScene(null)
    setLiveStats(null)
    setExportedStats(null)
    setExportError(undefined)
    setExportBlob(null)
    setPipelineSteps([])
    setSelectedStepIdx(-1)
    setStepComparisons([])
    setSkeletonDebugGlb(null)
    setSkeletonDebugFbx(null)
    setSkeletonMetricsGlb(null)
    setSkeletonMetricsFbx(null)
    setTextureThumbnails([])
    addLog(`--- Starting quality analysis (${effectiveFormat.toUpperCase()}) ---`)

    try {
      // --- Left: live editor quality — always captured at frame 0 ---
      // Pause animation and seek to frame 0 so the live scene snapshot is
      // consistent with the exported scene (which is also baked at frame 0).
      addLog('Collecting live scene meshes (frame 0)…')
      const wasPlayingAnalysis = animIsPlaying()
      let prevAnimTimeAnalysis = 0
      if (wasPlayingAnalysis) pauseAnimation()
      prevAnimTimeAnalysis = seekToFirstFrame()
      getSkeletonGLTFScene()?.parent?.updateMatrixWorld(true)

      const live = collectLiveScene()

      // Restore animation immediately — exporter doesn't need it frozen
      seekToTime(prevAnimTimeAnalysis)
      if (wasPlayingAnalysis) resumeAnimation()

      const ls = collectStats(live)
      if (ls.meshes.length === 0) {
        addLog('⚠ No bit meshes found in live scene — bits may still be loading or not yet parented to bones.')
      }
      addLog(`Live: ${ls.totalTris.toLocaleString()} tris across ${ls.meshes.length} mesh(es)`)
      setLiveScene(live)
      setLiveStats(ls)

      // --- Right: run export pipeline, parse back ---
      addLog(`Running export pipeline: target=${targetId}, format=${effectiveFormat}, decim=${decimEnabled}, atlas=${atlasEnabled}…`)

      const processingOverride: Partial<ExportProcessingOptions> = {
        decimation: { enabled: decimEnabled, targetTriangles: targetTris },
        atlasing: { enabled: atlasEnabled, resolution: atlasRes },
      }

      const result = await exportAvatar(placedBitsRef.current, {
        targetId,
        avatarName: avatarNameRef.current,
        poseId: effectivePoseId,
        processing: processingOverride,
        format: effectiveFormat,
        captureSteps: true,
        debugSkeletonCapture: effectiveFormat !== 'usdz',
      })

      if (!result.success || !result.blob) {
        const errMsg = result.errors.map((e) => e.message).join('; ') || 'Export failed'
        addLog(`Export error: ${errMsg}`)
        setExportError(errMsg)
        setIsRunning(false)
        return
      }

      if (result.warnings.length > 0) {
        result.warnings.forEach((w) => addLog(`⚠ ${w.message}`))
      }

      addLog(`Export succeeded (${(result.blob.size / 1024).toFixed(1)} KB). Storing blob…`)
      // Store blob + pipeline step previews immediately.
      setExportBlob(result.blob)
      if (result.steps?.length) {
        setPipelineSteps(result.steps)
        addLog(`Step previews ready: ${result.steps.map((s) => s.label).join(', ')}`)
      }

      // For non-GLB formats: skip GLTFLoader — use last pipeline step as the right panel preview
      if (effectiveFormat !== 'glb') {
        const lastStep = result.steps && result.steps.length > 0
          ? result.steps[result.steps.length - 1]
          : null
        if (lastStep) {
          const es = collectStats(lastStep.scene)
          setExportedScene(lastStep.scene)
          setExportedStats(es)
          setSelectedStepIdx(result.steps!.length - 1)
          addLog(`${effectiveFormat.toUpperCase()} right panel: "${lastStep.label}" step preview (${es.totalTris.toLocaleString()} tris)`)
          const thumbs = extractTextureThumbnailsFromScene(lastStep.scene)
          setTextureThumbnails(thumbs)
          addLog(`Texture thumbnails: ${thumbs.length} mesh(es), ${thumbs.filter(t => t.diffuse).length} with diffuse`)
        } else {
          addLog(`⚠ No pipeline steps captured — right panel will be empty`)
        }

        // Still run degradation comparisons for non-GLB pipeline steps
        if (result.steps && result.steps.length > 0) {
          addLog('Running degradation comparisons…')
          try {
            const liveSnapNonGlb = captureSceneSnapshot(live)
            const comparisonsNonGlb: StepComparison[] = []
            for (let i = 0; i < result.steps.length; i++) {
              const step = result.steps[i]
              const stepSnap = captureSceneSnapshot(step.scene)
              const cmp = await doImageComparison(liveSnapNonGlb, stepSnap, 0)
              comparisonsNonGlb.push({ stepIdx: i, similarity: cmp.similarity })
              addLog(`${step.label}: ${cmp.similarity.toFixed(1)}% vs live`)
            }
            setStepComparisons(comparisonsNonGlb)
          } catch (cmpErr) {
            addLog(`Degradation comparison error: ${cmpErr instanceof Error ? cmpErr.message : String(cmpErr)}`)
          }
        }

        addLog('Analysis complete.')
        setIsRunning(false)
        return
      }

      // Process GLB skeleton debug capture
      if (result.skeletonDebug) {
        setSkeletonDebugGlb(result.skeletonDebug)
        const metrics = computeSkeletonQualityMetrics(result.skeletonDebug)
        setSkeletonMetricsGlb(metrics)
        ;(window as Window & { __atomicRigSkeletonMetrics?: SkeletonQualityMetrics }).__atomicRigSkeletonMetrics = metrics
        console.log('[SkeletonDebug GLB]', JSON.stringify(metrics, null, 2))
        addLog(
          `Skeleton GLB: ref ${metrics.referencePassRate.toFixed(1)}% pass, ` +
          `pose ${metrics.posePassRate.toFixed(1)}% pass`
        )
      }

      // For GLB-format runs: also capture FBX skeleton debug
      addLog('Running FBX skeleton capture…')
      try {
        const fbxResult = await exportAvatar(placedBitsRef.current, {
          targetId,
          avatarName: avatarNameRef.current,
          poseId: effectivePoseId,
          processing: processingOverride,
          format: 'fbx',
          debugSkeletonCapture: true,
        })
        if (fbxResult.skeletonDebug) {
          setSkeletonDebugFbx(fbxResult.skeletonDebug)
          const fbxMetrics = computeSkeletonQualityMetrics(fbxResult.skeletonDebug)
          setSkeletonMetricsFbx(fbxMetrics)
          addLog(
            `Skeleton FBX: ref ${fbxMetrics.referencePassRate.toFixed(1)}% pass, ` +
            `pose ${fbxMetrics.posePassRate.toFixed(1)}% pass`
          )
        }
      } catch (fbxErr) {
        addLog(`FBX skeleton capture failed: ${fbxErr instanceof Error ? fbxErr.message : String(fbxErr)}`)
      }

      const arrayBuf = await result.blob.arrayBuffer()
      addLog(`Buffer ready (${(arrayBuf.byteLength / 1024).toFixed(1)} KB). Invoking GLTFLoader…`)
      const loader = new GLTFLoader()
      const gltf: GLTF = await new Promise((resolve, reject) => {
        loader.parse(arrayBuf, '', (g) => {
          addLog(`GLTFLoader callback: gltf=${!!g}, scene=${!!(g as GLTF & { scene?: unknown })?.scene}`)
          resolve(g)
        }, (err) => {
          addLog(`GLTFLoader error callback fired: ${err}`)
          reject(err)
        })
      })

      if (!gltf || !gltf.scene) {
        throw new Error(
          !gltf
            ? 'GLTFLoader returned a null/undefined gltf object'
            : 'GLTFLoader returned null gltf.scene — the GLB has no default scene node'
        )
      }

      // Force world-matrix update so bounding-box fit is correct
      gltf.scene.updateMatrixWorld(true)

      const es = collectStats(gltf.scene)
      addLog(`Exported: ${es.totalTris.toLocaleString()} tris across ${es.meshes.length} mesh(es), ${es.skinnedMeshCount} skinned`)

      // Diagnostic: report scene bounding box so scale issues are detectable in the log
      const loadedBox = new THREE.Box3().setFromObject(gltf.scene, true)
      if (loadedBox.isEmpty()) {
        addLog('⚠ Loaded GLB scene bounding box is empty — no visible geometry found.')
      } else {
        const bsize = loadedBox.getSize(new THREE.Vector3())
        addLog(`Loaded GLB bounds: ${bsize.x.toFixed(3)}×${bsize.y.toFixed(3)}×${bsize.z.toFixed(3)} m` +
               (bsize.length() > 20 ? ' ⚠ scale may be wrong' : ''))
      }
      setExportedScene(gltf.scene)
      setExportedStats(es)

      // Extract texture thumbnails from the parsed GLB scene
      const glbThumbs = extractTextureThumbnailsFromScene(gltf.scene)
      setTextureThumbnails(glbThumbs)
      if (glbThumbs.length > 0) {
        addLog(`Texture thumbnails: ${glbThumbs.length} mesh(es), ${glbThumbs.filter(t => t.diffuse).length} with diffuse`)
      }

      // Auto-run degradation comparisons: capture live scene once, then compare
      // each pipeline step and the final GLB against it.
      if (result.steps && result.steps.length > 0) {
        addLog('Running degradation comparisons…')
        try {
          const liveSnap = captureSceneSnapshot(live)
          const comparisons: StepComparison[] = []

          for (let i = 0; i < result.steps.length; i++) {
            const step = result.steps[i]
            const stepSnap = captureSceneSnapshot(step.scene)
            const cmp = await doImageComparison(liveSnap, stepSnap, 0)
            comparisons.push({ stepIdx: i, similarity: cmp.similarity })
            addLog(`${step.label}: ${cmp.similarity.toFixed(1)}% vs live`)
          }

          const finalSnap = captureSceneSnapshot(gltf.scene)
          const finalCmp = await doImageComparison(liveSnap, finalSnap, 0)
          comparisons.push({ stepIdx: -1, similarity: finalCmp.similarity })
          addLog(`Final GLB: ${finalCmp.similarity.toFixed(1)}% vs live`)

          setStepComparisons(comparisons)
        } catch (cmpErr) {
          addLog(`Degradation comparison error: ${cmpErr instanceof Error ? cmpErr.message : String(cmpErr)}`)
        }
      }

      addLog('Analysis complete.')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      addLog(`ERROR: ${msg}`)
      setExportError(msg)
    }

    setIsRunning(false)
  }, [targetId, format, poseId, decimEnabled, targetTris, atlasEnabled, atlasRes, addLog])

  // ---------------------------------------------------------------------------
  // Load avatar by ID from the API
  // ---------------------------------------------------------------------------
  const loadAvatarById = useCallback(async (avatarId: string) => {
    const id = avatarId.trim()
    if (!id) return
    setIsLoadingAvatar(true)
    setLoadAvatarError(null)
    addLog(`Loading avatar ${id}…`)
    try {
      const res = await fetch(`/api/avatars/${id}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`)
      const json = await res.json()
      const row = json.avatar
      if (!row?.data) throw new Error('No avatar.data in response')
      // row.data is the serialized Avatar JSONB — parse through deserializeAvatar for normalization
      const avatarObj = deserializeAvatar(JSON.stringify(row.data))
      const result = await hydrateStoreAsync(avatarObj)
      addLog(`Avatar loaded: ${row.name ?? row.id} (${result.warnings.length ? result.warnings.join(', ') : 'no warnings'})`)
      if (result.missingBits?.length) addLog(`⚠ Missing bits: ${result.missingBits.join(', ')}`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setLoadAvatarError(msg)
      addLog(`Load avatar failed: ${msg}`)
    } finally {
      setIsLoadingAvatar(false)
    }
  }, [addLog])

  // ---------------------------------------------------------------------------
  // Combinatorial test — runs all (target × format) combinations
  // ---------------------------------------------------------------------------
  const runAllCombinations = useCallback(async () => {
    if (placedBitsRef.current.length === 0) {
      addLog('⚠ No bits placed — load an avatar or place bits before running combo test')
      return
    }
    setIsRunningCombos(true)
    setComboResults([])

    // --- Capture goal image from the live scene at frame 0 ---
    addLog('--- Combo matrix: capturing goal snapshot (frame 0) ---')
    let goalUrl: string | null = null
    const wasPlaying = animIsPlaying()
    let prevAnimTime = 0
    try {
      // Pause and seek to frame 0 so every snapshot in this run is deterministic
      if (wasPlaying) pauseAnimation()
      prevAnimTime = seekToFirstFrame()
      // Force bone matrices to propagate to the static bit meshes
      const skeletonScene = getSkeletonGLTFScene()
      skeletonScene?.parent?.updateMatrixWorld(true)

      const liveForCapture = collectLiveScene()
      goalUrl = captureSceneSnapshot(liveForCapture)
      setGoalCapture(goalUrl)
      addLog(`Goal captured at frame 0 (${goalUrl.length} bytes)`)
    } catch (e) {
      addLog(`⚠ Goal capture failed: ${e instanceof Error ? e.message : String(e)}`)
    }
    // NOTE: we keep animation paused at frame 0 for the entire combo run so
    // every export and snapshot sees the same skeleton pose. We restore below.

    // --- Build combo list ---
    const comboDefs = buildComboTests(comboMatrixConfig)
    const initial: ComboTestResult[] = comboDefs.map((def, i) => ({
      ...def,
      id: `combo-${i}`,
      status: 'pending' as const,
    }))
    setComboResults(initial)
    const results = [...initial]

    addLog(`--- Running ${results.length} combinations ---`)

    for (let i = 0; i < results.length; i++) {
      const r = results[i]
      results[i] = { ...r, status: 'running' }
      setComboResults([...results])
      const label = `${r.targetId}×${r.format} [${r.meshCombine}${r.decimEnabled ? ` ${r.targetTriangles}tri` : ''}${r.atlasEnabled ? ` atlas${r.atlasResolution}` : ''}]`
      addLog(`Testing ${label}…`)
      try {
        const processingOverride: Partial<ExportProcessingOptions> = {
          meshCombining: r.meshCombine,
          decimation: { enabled: r.decimEnabled, targetTriangles: r.targetTriangles },
          atlasing: { enabled: r.atlasEnabled, resolution: r.atlasResolution },
        }
        const exportResult = await exportAvatar(placedBitsRef.current, {
          targetId: r.targetId,
          avatarName: avatarNameRef.current,
          format: r.format,
          captureSteps: true,
          processing: processingOverride,
        })

        if (exportResult.success && exportResult.blob) {
          const sizeKb = Math.round(exportResult.blob.size / 1024)

          // --- Visual comparison against goal ---
          let snapshot: string | undefined
          let similarity: number | undefined
          let diffUrl: string | undefined

          if (goalUrl && exportResult.steps && exportResult.steps.length > 0) {
            try {
              const lastStep = exportResult.steps[exportResult.steps.length - 1]
              snapshot = captureSceneSnapshot(lastStep.scene)
              const cmp = await doImageComparison(goalUrl, snapshot, SIMILARITY_THRESHOLD)
              similarity = cmp.similarity
              diffUrl = cmp.diffUrl
            } catch (e) {
              addLog(`  ⚠ Visual comparison failed: ${e instanceof Error ? e.message : String(e)}`)
            }
          }

          results[i] = { ...results[i], status: 'pass', sizeKb, snapshot, similarity, diffUrl }
          addLog(`  ✓ ${label}: ${sizeKb} KB${similarity != null ? ` · ${similarity.toFixed(1)}% sim` : ''}`)
        } else {
          const errMsg = exportResult.errors.map((e) => e.message).join('; ') || 'Unknown error'
          results[i] = { ...results[i], status: 'fail', error: errMsg }
          addLog(`  ✗ ${label}: ${errMsg}`)
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        results[i] = { ...results[i], status: 'fail', error: msg }
        addLog(`  ✗ ${label}: ${msg}`)
      }
      setComboResults([...results])
    }

    const passed = results.filter((r) => r.status === 'pass').length
    addLog(`Combo matrix complete: ${passed}/${results.length} passed`)
    setIsRunningCombos(false)

    // Restore animation state now that all exports + snapshots are done
    seekToTime(prevAnimTime)
    if (wasPlaying) resumeAnimation()
  }, [addLog, comboMatrixConfig])

  const compareSnapshots = useCallback(async () => {
    const leftUrl = leftCaptureRef.current?.()
    const rightUrl = rightCaptureRef.current?.()
    if (!leftUrl || !rightUrl) {
      addLog('Capture failed — run analysis first so both viewports are populated')
      return
    }
    setIsComparing(true)
    try {
      const dynamicThreshold = computeQualityThreshold(decimEnabled, targetTris, atlasEnabled, atlasRes, liveStats, exportedStats)
      const result = await doImageComparison(leftUrl, rightUrl, dynamicThreshold)
      setComparison({ ...result, threshold: dynamicThreshold })
      addLog(
        `Snapshot comparison: ${result.similarity.toFixed(1)}% similar — ` +
        (result.pass ? `PASS ✓ (above ${dynamicThreshold}% threshold)` : `FAIL ✗ (below ${dynamicThreshold}% threshold)`)
      )
    } catch (e) {
      addLog(`Comparison error: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setIsComparing(false)
    }
  }, [addLog, decimEnabled, targetTris, atlasEnabled, atlasRes, liveStats, exportedStats])

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  return (
    <div data-testid="export-quality-debug-panel" className="fixed inset-0 z-[200] bg-gray-950/95 backdrop-blur-sm flex flex-col overflow-hidden">
      {/* ─── Top bar ──────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 px-5 py-3 border-b border-gray-800 shrink-0">
        <div className="flex items-center gap-2">
          <h1 className="text-base font-bold text-white">Export Quality Debug</h1>
          <span className="text-[10px] bg-amber-900 text-amber-300 px-1.5 py-0.5 rounded font-semibold">DEV</span>
        </div>
        <span className="text-xs text-gray-500">A/B compare editor quality vs downloaded file &mdash; all formats &amp; targets</span>
        <div className="ml-auto flex items-center gap-2">
          {/* Display mode */}
          <div className="flex rounded-lg overflow-hidden border border-gray-700 text-xs">
            {(['textured', 'wireframe', 'uv-checker'] as DisplayMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => setDisplayMode(mode)}
                className={`px-3 py-1.5 transition-colors ${displayMode === mode ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-gray-200'}`}
              >
                {mode === 'textured' ? 'Textured' : mode === 'wireframe' ? 'Wireframe' : 'UV Check'}
              </button>
            ))}
          </div>
          {/* Snapshot comparison */}
          <button
            onClick={compareSnapshots}
            disabled={isComparing || !liveScene || !exportedScene}
            title="Render a snapshot from both synced viewports and compare pixels"
            className="px-3 py-1.5 bg-purple-800 hover:bg-purple-700 disabled:bg-gray-700 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg transition-colors"
          >
            {isComparing ? 'Comparing…' : 'Capture & Compare'}
          </button>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white ml-2 text-xl leading-none px-2"
            title="Close (Esc)"
          >
            ×
          </button>
        </div>
      </div>

      {/* ─── Tab switcher ────────────────────────────────────────────────── */}
      <div className="flex items-center gap-0 px-5 border-b border-gray-800 shrink-0">
        {(['quality', 'skeleton'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            disabled={tab === 'skeleton' && !hasSkeletonData}
            className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
              activeTab === tab
                ? 'border-blue-500 text-white'
                : 'border-transparent text-gray-500 hover:text-gray-300 disabled:opacity-30 disabled:cursor-not-allowed'
            }`}
          >
            {tab === 'quality' ? 'Quality' : 'Skeleton'}
            {tab === 'skeleton' && activeSkeletonMetrics && (
              <span className={`ml-2 text-[10px] font-mono px-1 rounded ${
                activeSkeletonMetrics.referencePassRate >= 99 ? 'bg-green-900 text-green-300' : 'bg-red-900 text-red-300'
              }`}>
                {activeSkeletonMetrics.referencePassRate.toFixed(0)}%
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ─── Scrollable body ─────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0">

        {/* ─── Avatar-by-ID Loader ─────────────────────────────────────── */}
        <div className="flex items-center gap-3 bg-gray-900 border border-gray-800 rounded-xl px-4 py-2.5 flex-wrap">
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider shrink-0">Load Avatar</span>
          <input
            type="text"
            value={loadAvatarIdInput}
            onChange={(e) => setLoadAvatarIdInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') loadAvatarById(loadAvatarIdInput) }}
            placeholder="Avatar ID (UUID)"
            className="flex-1 min-w-48 px-2.5 py-1.5 bg-gray-800 border border-gray-700 rounded text-sm text-white font-mono placeholder-gray-600 focus:outline-none focus:border-blue-500"
          />
          <button
            onClick={() => loadAvatarById(loadAvatarIdInput)}
            disabled={isLoadingAvatar || !loadAvatarIdInput.trim()}
            className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-600 disabled:bg-gray-700 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg transition-colors"
          >
            {isLoadingAvatar ? 'Loading…' : 'Load'}
          </button>
          <button
            onClick={() => { setLoadAvatarIdInput('c83c8c72-487a-41bc-b98a-27e25b3dfba0'); loadAvatarById('c83c8c72-487a-41bc-b98a-27e25b3dfba0') }}
            disabled={isLoadingAvatar}
            title="Load avatar c83c8c72 (FBX scrambled texture repro case)"
            className="px-3 py-1.5 bg-amber-800 hover:bg-amber-700 disabled:bg-gray-700 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg transition-colors"
          >
            Load Repro
          </button>
          {loadAvatarError && (
            <span className="text-xs text-red-400 font-mono">{loadAvatarError}</span>
          )}
        </div>

        {/* Settings + Run row */}
        <div className="flex flex-wrap items-end gap-4 bg-gray-900 border border-gray-800 rounded-xl px-4 py-3">
          {/* Target */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">Export Target</label>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white"
            >
              {EXPORT_TARGETS.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </div>

          {/* Pose */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">Pose</label>
            <select
              value={poseId ?? ''}
              onChange={(e) => setPoseId((e.target.value || undefined) as PoseId | undefined)}
              className="bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white"
            >
              <option value="">Current pose</option>
              <option value="t-pose">T-Pose</option>
              <option value="a-pose">A-Pose</option>
            </select>
          </div>

          {/* Format */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">Format</label>
            <div className="flex rounded-lg overflow-hidden border border-gray-700 text-xs">
              {(() => {
                const t = EXPORT_TARGETS.find((t) => t.id === targetId)
                const supported = t?.supportedFormats ?? ['glb', 'fbx', 'usdz']
                return supported.map((fmt) => (
                  <button
                    key={fmt}
                    onClick={() => setFormat(fmt)}
                    className={`px-3 py-1.5 uppercase font-semibold transition-colors ${
                      format === fmt ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    {fmt}
                  </button>
                ))
              })()}
            </div>
          </div>

          {/* Decimation */}
          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={decimEnabled}
              onChange={(e) => setDecimEnabled(e.target.checked)}
              className="w-4 h-4 accent-blue-500"
            />
            <span className="text-gray-300">Decimate</span>
          </label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={targetTris}
              onChange={(e) => setTargetTris(Math.max(4, parseInt(e.target.value) || 4))}
              disabled={!decimEnabled}
              className="w-20 px-2 py-1.5 bg-gray-800 border border-gray-700 rounded text-sm text-white disabled:opacity-40"
              step={500}
              min={4}
            />
            <span className="text-xs text-gray-500">tris</span>
          </div>

          {/* Atlas */}
          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={atlasEnabled}
              onChange={(e) => setAtlasEnabled(e.target.checked)}
              className="w-4 h-4 accent-blue-500"
            />
            <span className="text-gray-300">Atlas</span>
          </label>
          <select
            value={atlasRes}
            onChange={(e) => setAtlasRes(parseInt(e.target.value) as 512 | 1024 | 2048 | 4096)}
            disabled={!atlasEnabled}
            className="bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-sm text-white disabled:opacity-40"
          >
            <option value={512}>512px</option>
            <option value={1024}>1024px</option>
            <option value={2048}>2048px</option>
            <option value={4096}>4096px</option>
          </select>

          {/* Run + Combo buttons */}
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => setShowMatrixConfig((v) => !v)}
              title="Configure combo test matrix — targets, formats, mesh combine, decimation, atlas"
              className={`px-3 py-2 text-sm font-semibold rounded-lg border transition-colors ${
                showMatrixConfig
                  ? 'bg-teal-900 border-teal-600 text-teal-200'
                  : 'bg-gray-800 border-gray-700 text-gray-400 hover:text-gray-200'
              }`}
            >
              Matrix {showMatrixConfig ? '▲' : '▼'}
            </button>
            <button
              onClick={() => runAllCombinations()}
              disabled={isRunning || isRunningCombos}
              title="Run the configured combo matrix — capture goal snapshot and compare each export visually"
              className="px-4 py-2 bg-teal-700 hover:bg-teal-600 disabled:bg-gray-700 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {isRunningCombos ? 'Testing…' : `Test Matrix (${buildComboTests(comboMatrixConfig).length})`}
            </button>
            <button
              onClick={() => runAnalysis()}
              disabled={isRunning || isRunningCombos}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {isRunning ? 'Running…' : `Run Analysis (${format.toUpperCase()})`}
            </button>
          </div>
        </div>

        {/* ─── Combo Matrix Config ──────────────────────────────────────── */}
        {showMatrixConfig && (
          <div className="bg-gray-900 border border-teal-900 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-teal-300 uppercase tracking-wider">Combo Matrix Config</h3>
              <span className="text-gray-500 ml-auto">{buildComboTests(comboMatrixConfig).length} combinations</span>
              <button
                onClick={() => setComboMatrixConfig(DEFAULT_COMBO_MATRIX)}
                className="text-gray-500 hover:text-gray-300 transition-colors"
              >reset</button>
            </div>

            {/* Targets */}
            <div className="flex items-start gap-3 flex-wrap">
              <span className="text-gray-400 w-20 shrink-0 mt-0.5">Targets</span>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {EXPORT_TARGETS.map((t) => (
                  <label key={t.id} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={comboMatrixConfig.targets[t.id] ?? false}
                      onChange={(e) => setComboMatrixConfig((prev) => ({
                        ...prev,
                        targets: { ...prev.targets, [t.id]: e.target.checked },
                      }))}
                      className="accent-teal-500"
                    />
                    <span className="text-gray-300">{t.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Formats */}
            <div className="flex items-start gap-3 flex-wrap">
              <span className="text-gray-400 w-20 shrink-0 mt-0.5">Formats</span>
              <div className="flex gap-4">
                {(['glb', 'fbx', 'usdz'] as const).map((f) => (
                  <label key={f} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={comboMatrixConfig.formats[f]}
                      onChange={(e) => setComboMatrixConfig((prev) => ({
                        ...prev,
                        formats: { ...prev.formats, [f]: e.target.checked },
                      }))}
                      className="accent-teal-500"
                    />
                    <span className="text-gray-300 uppercase font-mono">{f}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Mesh Combine */}
            <div className="flex items-start gap-3 flex-wrap">
              <span className="text-gray-400 w-20 shrink-0 mt-0.5">Combine</span>
              <div className="flex gap-4">
                {(['full', 'per-material', 'per-bit'] as const).map((c) => (
                  <label key={c} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={comboMatrixConfig.combine[c]}
                      onChange={(e) => setComboMatrixConfig((prev) => ({
                        ...prev,
                        combine: { ...prev.combine, [c]: e.target.checked },
                      }))}
                      className="accent-teal-500"
                    />
                    <span className="text-gray-300 font-mono">{c}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Decimation presets */}
            <div className="flex items-start gap-3 flex-wrap">
              <span className="text-gray-400 w-20 shrink-0 mt-0.5">Decimation</span>
              <div className="flex flex-wrap gap-x-3 gap-y-1.5 items-center">
                {comboMatrixConfig.decimPresets.map((preset, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={preset.enabled}
                      onChange={(e) => setComboMatrixConfig((prev) => {
                        const decimPresets = [...prev.decimPresets]
                        decimPresets[i] = { ...decimPresets[i], enabled: e.target.checked }
                        return { ...prev, decimPresets }
                      })}
                      className="accent-teal-500"
                    />
                    {preset.triangles === 0 ? (
                      <span className="text-gray-300 font-mono">off</span>
                    ) : (
                      <input
                        type="number"
                        value={preset.triangles}
                        onChange={(e) => setComboMatrixConfig((prev) => {
                          const decimPresets = [...prev.decimPresets]
                          decimPresets[i] = { ...decimPresets[i], triangles: Math.max(4, parseInt(e.target.value) || 4) }
                          return { ...prev, decimPresets }
                        })}
                        className="w-16 px-1.5 py-0.5 bg-gray-800 border border-gray-700 rounded text-gray-200 font-mono text-xs"
                        min={4}
                        step={1000}
                      />
                    )}
                    {preset.triangles > 0 && <span className="text-gray-500">tris</span>}
                  </div>
                ))}
                <button
                  onClick={() => setComboMatrixConfig((prev) => ({
                    ...prev,
                    decimPresets: [...prev.decimPresets, { label: 'custom', triangles: 7500, enabled: true }],
                  }))}
                  className="text-gray-500 hover:text-teal-400 transition-colors ml-1"
                  title="Add custom decimation preset"
                >+ add</button>
              </div>
            </div>

            {/* Atlas presets */}
            <div className="flex items-start gap-3 flex-wrap">
              <span className="text-gray-400 w-20 shrink-0 mt-0.5">Atlas</span>
              <div className="flex flex-wrap gap-x-3 gap-y-1.5 items-center">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={comboMatrixConfig.atlasOff}
                    onChange={(e) => setComboMatrixConfig((prev) => ({ ...prev, atlasOff: e.target.checked }))}
                    className="accent-teal-500"
                  />
                  <span className="text-gray-300 font-mono">off</span>
                </label>
                {comboMatrixConfig.atlasPresets.map((preset, i) => (
                  <label key={i} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={preset.enabled}
                      onChange={(e) => setComboMatrixConfig((prev) => {
                        const atlasPresets = [...prev.atlasPresets]
                        atlasPresets[i] = { ...atlasPresets[i], enabled: e.target.checked }
                        return { ...prev, atlasPresets }
                      })}
                      className="accent-teal-500"
                    />
                    <span className="text-gray-300 font-mono">{preset.label}px</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ─── Skeleton tab content ─────────────────────────────────────── */}
        {activeTab === 'skeleton' && hasSkeletonData && (
          <>
            {/* Format toggle + pose compute shortcuts */}
            <div className="flex items-center gap-4 flex-wrap">
              <span className="text-xs text-gray-500">File format:</span>
              <div className="flex rounded-lg overflow-hidden border border-gray-700 text-xs">
                {(['glb', 'fbx'] as const).map((fmt) => {
                  const metrics = fmt === 'glb' ? skeletonMetricsGlb : skeletonMetricsFbx
                  const available = !!(fmt === 'glb' ? skeletonDebugGlb : skeletonDebugFbx)
                  return (
                    <button
                      key={fmt}
                      onClick={() => setDebugFormat(fmt)}
                      disabled={!available}
                      className={`px-3 py-1.5 transition-colors uppercase font-semibold disabled:opacity-40 disabled:cursor-not-allowed ${
                        debugFormat === fmt
                          ? 'bg-blue-600 text-white'
                          : 'bg-gray-800 text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      {fmt}
                      {metrics && (
                        <span className={`ml-1.5 text-[9px] font-mono px-0.5 rounded ${
                          metrics.referencePassRate >= 99 ? 'text-green-400' : 'text-red-400'
                        }`}>
                          {metrics.referencePassRate.toFixed(0)}%
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <span className="text-xs text-gray-500 ml-2">Re-run with pose:</span>
              {(['t-pose', 'a-pose'] as const).map((p) => (
                <button
                  key={p}
                  disabled={isRunning}
                  onClick={() => { setPoseId(p); runAnalysis(p) }}
                  className="px-2.5 py-1 rounded text-xs bg-gray-800 border border-gray-700 text-gray-300 hover:text-white hover:border-gray-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors uppercase font-mono"
                >
                  {p === 't-pose' ? 'T-Pose' : 'A-Pose'}
                </button>
              ))}
            </div>
            {activeSkeletonDebug && activeSkeletonMetrics && (
              <SkeletonDebugTab capture={activeSkeletonDebug} initialMetrics={activeSkeletonMetrics} />
            )}
          </>
        )}

        {/* ─── Quality tab content ──────────────────────────────────────── */}
        {activeTab === 'quality' && (
        <>

        {/* 2-panel viewports */}
        <div className="grid grid-cols-2 gap-4">
          <ViewportPanel
            label="Editor Quality"
            badge="LIVE"
            badgeColor="bg-green-800 text-green-200"
            scene={liveScene}
            stats={liveStats}
            loading={isRunning && !liveScene}
            displayMode={displayMode}
            uvChecker={uvChecker}
            syncRef={leftControlsRef}
            captureRef={leftCaptureRef}
          />
          {/* Right panel: step selector + viewport */}
          <div className="flex flex-col gap-0">
            {/* Pipeline step selector — only shown after analysis with captureSteps */}
            {pipelineSteps.length > 0 && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-800 border border-gray-700 rounded-t-lg text-xs flex-wrap">
                <span className="text-gray-400 shrink-0 mr-1">Pipeline step:</span>
                {pipelineSteps.map((step, i) => (
                  <button
                    key={step.formatterName}
                    onClick={() => setSelectedStepIdx(i)}
                    title={`${step.triCount.toLocaleString()} tris · ${step.meshCount} mesh(es)`}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      selectedStepIdx === i
                        ? 'bg-blue-600 text-white'
                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }`}
                  >
                    {step.label}
                    <span className="ml-1 opacity-50 text-[10px]">{step.triCount.toLocaleString()}</span>
                  </button>
                ))}
                {format === 'glb' && (
                  <button
                    onClick={() => setSelectedStepIdx(-1)}
                    title="Show the final exported GLB (round-trip through GLTFExporter + GLTFLoader)"
                    className={`px-2 py-0.5 rounded transition-colors ${
                      selectedStepIdx === -1
                        ? 'bg-green-700 text-white'
                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }`}
                  >
                    Final GLB
                  </button>
                )}
              </div>
            )}
            <ViewportPanel
              label="Download Quality"
              badge={selectedStepIdx >= 0 ? `STEP: ${pipelineSteps[selectedStepIdx]?.label}` : 'EXPORTED'}
              badgeColor={selectedStepIdx >= 0 ? 'bg-purple-900 text-purple-200' : 'bg-blue-900 text-blue-200'}
              scene={selectedStepIdx >= 0 ? (pipelineSteps[selectedStepIdx]?.scene ?? null) : exportedScene}
              stats={selectedStepIdx >= 0
                ? (pipelineSteps[selectedStepIdx] ? {
                    meshes: pipelineSteps[selectedStepIdx].meshStats,
                    totalTris: pipelineSteps[selectedStepIdx].triCount,
                    totalVerts: pipelineSteps[selectedStepIdx].meshStats.reduce(
                      (s, m) => s + m.vertices, 0
                    ),
                    materialCount: pipelineSteps[selectedStepIdx].materialCount,
                    skinnedMeshCount: pipelineSteps[selectedStepIdx].skinnedMeshCount,
                  } : null)
                : exportedStats}
              loading={isRunning && !exportedScene && !exportError && pipelineSteps.length === 0}
              error={selectedStepIdx === -1 ? exportError : undefined}
              onDownload={exportBlob ? () => downloadGLB(exportBlob, `${avatarNameRef.current}.${format}`) : undefined}
              displayMode={displayMode}
              uvChecker={uvChecker}
              syncRef={rightControlsRef}
              masterRef={leftControlsRef}
              captureRef={rightCaptureRef}
            />
          </div>
        </div>

        {/* Pipeline Degradation table — shown after analysis when comparisons are ready */}
        {pipelineSteps.length > 0 && stepComparisons.length > 0 && (
          <PipelineDegradationTable
            steps={pipelineSteps}
            stepComparisons={stepComparisons}
            exportedStats={exportedStats}
            selectedStepIdx={selectedStepIdx}
            onSelectStep={setSelectedStepIdx}
          />
        )}

        {/* Snapshot comparison result */}
        {comparison && (
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className="flex items-center gap-3 mb-3 flex-wrap">
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Snapshot Comparison</h3>
              <span className={`text-xs px-2 py-0.5 rounded font-bold ${
                comparison.contentCoverage < 0.5
                  ? 'bg-gray-800 text-gray-400'
                  : comparison.pass ? 'bg-green-900 text-green-300' : 'bg-red-900 text-red-300'
              }`}>
                {comparison.contentCoverage < 0.5 ? 'NO CONTENT' : comparison.pass ? '\u2713 PASS' : '\u2717 FAIL'}
              </span>
              <span className="text-sm font-mono font-bold text-white">{comparison.similarity.toFixed(1)}%</span>
              <span className="text-xs text-gray-500">
                of content pixels match (threshold: {comparison.threshold}%)
              </span>
              <span className="text-xs text-gray-600 ml-1">
                · {comparison.contentCoverage.toFixed(1)}% content coverage
              </span>
              <button onClick={() => setComparison(null)} className="ml-auto text-xs text-gray-600 hover:text-gray-400">clear</button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Editor Quality', url: comparison.leftUrl, accent: 'text-green-400' },
                { label: 'Download Quality', url: comparison.rightUrl, accent: 'text-blue-400' },
                { label: 'Diff (green=match · red=mismatch)', url: comparison.diffUrl, accent: 'text-amber-400' },
              ].map(({ label, url, accent }) => (
                <div key={label} className="flex flex-col gap-1.5">
                  <span className={`text-xs font-semibold ${accent}`}>{label}</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={label}
                    className="w-full rounded border border-gray-700 bg-gray-950"
                    style={{ imageRendering: 'pixelated' }}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Texture thumbnails — shown after any format analysis */}
        {textureThumbnails.length > 0 && (
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-3">
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Texture Maps</h3>
              <span className="text-xs text-gray-600">{textureThumbnails.length} mesh(es) — inspect for scrambled/missing textures</span>
              <button onClick={() => setTextureThumbnails([])} className="ml-auto text-xs text-gray-600 hover:text-gray-400">clear</button>
            </div>
            <div className="space-y-3">
              {textureThumbnails.map((t, i) => (
                <div key={i} className="flex items-start gap-3">
                  <div className="w-28 shrink-0">
                    <div className="text-xs font-mono text-gray-300 truncate" title={t.meshName}>{t.meshName}</div>
                    <div className="text-[10px] text-gray-600">mesh {i}</div>
                  </div>
                  {(['diffuse', 'normal', 'emissive', 'orm'] as const).map((channel) => (
                    <div key={channel} className="flex flex-col items-center gap-1">
                      <span className="text-[10px] text-gray-500 uppercase tracking-wide">{channel}</span>
                      {t[channel] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={t[channel]}
                          alt={`${t.meshName} ${channel}`}
                          className="w-16 h-16 object-cover rounded border border-gray-700 bg-gray-950"
                          style={{ imageRendering: 'pixelated' }}
                        />
                      ) : (
                        <div className="w-16 h-16 rounded border border-gray-800 bg-gray-950 flex items-center justify-center text-[10px] text-gray-700">—</div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Diff table — only when both sides have data */}
        {liveStats && exportedStats && (
          <DiffTable liveStats={liveStats} exportedStats={exportedStats} />
        )}

        {/* Pipeline log */}
        {log.length > 0 && (
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-3">
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Pipeline Log</h3>
              <button onClick={() => setLog([])} className="text-xs text-gray-600 hover:text-gray-400">clear</button>
            </div>
            <div className="max-h-40 overflow-y-auto space-y-0.5 font-mono text-xs">
              {log.map((line, i) => (
                <div
                  key={i}
                  className={
                    line.includes('ERROR') ? 'text-red-400' :
                    line.includes('⚠') ? 'text-amber-400' :
                    line.includes('---') ? 'text-blue-400 font-semibold' :
                    'text-gray-400'
                  }
                >
                  {line}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Combinatorial test results */}
        {comboResults.length > 0 && (
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-3 flex-wrap">
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Combo Matrix Results</h3>
              <span className="text-xs text-gray-600">
                {comboResults.filter(r => r.status === 'pass').length}/{comboResults.length} passed
              </span>
              {goalCapture && (
                <div className="flex items-center gap-1.5 ml-2">
                  <span className="text-[10px] text-gray-500">goal:</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={goalCapture}
                    alt="goal"
                    className="w-8 h-8 rounded border border-green-800 bg-gray-950 object-cover"
                    style={{ imageRendering: 'pixelated' }}
                    title="Editor goal snapshot — all exports are compared against this"
                  />
                </div>
              )}
              {!isRunningCombos && (
                <button onClick={() => { setComboResults([]); setGoalCapture(null) }} className="ml-auto text-xs text-gray-600 hover:text-gray-400">clear</button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono border-collapse">
                <thead>
                  <tr className="text-gray-500 text-[10px]">
                    <th className="text-left pb-1.5 pr-2">Target</th>
                    <th className="text-left pb-1.5 px-1">Fmt</th>
                    <th className="text-left pb-1.5 px-1">Combine</th>
                    <th className="text-left pb-1.5 px-1">Decim</th>
                    <th className="text-left pb-1.5 px-1">Atlas</th>
                    <th className="text-center pb-1.5 px-1">Status</th>
                    <th className="text-right pb-1.5 px-1">Size</th>
                    <th className="text-center pb-1.5 px-1">Goal</th>
                    <th className="text-center pb-1.5 px-1">Export</th>
                    <th className="text-center pb-1.5 px-1">Diff</th>
                    <th className="text-right pb-1.5 px-1">Sim%</th>
                    <th className="text-left pb-1.5 pl-2">Error</th>
                    <th className="pb-1.5"></th>
                  </tr>
                </thead>
                <tbody>
                  {comboResults.map((r) => (
                    <tr key={r.id} className="border-t border-gray-800 hover:bg-gray-800/30 align-middle">
                      <td className="py-1.5 pr-2 text-gray-300 whitespace-nowrap">{r.targetLabel}</td>
                      <td className="py-1.5 px-1 text-gray-400 uppercase">{r.format}</td>
                      <td className="py-1.5 px-1 text-gray-400">{r.meshCombine}</td>
                      <td className="py-1.5 px-1 text-gray-400">
                        {r.decimEnabled ? `${(r.targetTriangles / 1000).toFixed(0)}k` : 'off'}
                      </td>
                      <td className="py-1.5 px-1 text-gray-400">
                        {r.atlasEnabled ? `${r.atlasResolution}` : 'off'}
                      </td>
                      <td className="py-1.5 px-1 text-center">
                        {r.status === 'pending' && <span className="text-gray-600">—</span>}
                        {r.status === 'running' && <span className="text-blue-400 animate-pulse">⌛</span>}
                        {r.status === 'pass'    && <span className="text-green-400">✓</span>}
                        {r.status === 'fail'    && <span className="text-red-400">✗</span>}
                      </td>
                      <td className="py-1.5 px-1 text-right text-gray-400 whitespace-nowrap">
                        {r.sizeKb != null ? `${r.sizeKb} KB` : '—'}
                      </td>
                      {/* Goal thumbnail */}
                      <td className="py-1 px-1 text-center">
                        {goalCapture ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={goalCapture}
                            alt="goal"
                            className="w-10 h-10 object-cover rounded border border-green-900 bg-gray-950 mx-auto"
                            style={{ imageRendering: 'pixelated' }}
                          />
                        ) : <span className="text-gray-700">—</span>}
                      </td>
                      {/* Export snapshot */}
                      <td className="py-1 px-1 text-center">
                        {r.snapshot ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={r.snapshot}
                            alt="export"
                            className="w-10 h-10 object-cover rounded border border-gray-700 bg-gray-950 mx-auto"
                            style={{ imageRendering: 'pixelated' }}
                            title={`Export snapshot — ${r.similarity != null ? r.similarity.toFixed(1) + '% similar' : 'no comparison'}`}
                          />
                        ) : <span className="text-gray-700">—</span>}
                      </td>
                      {/* Diff thumbnail */}
                      <td className="py-1 px-1 text-center">
                        {r.diffUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={r.diffUrl}
                            alt="diff"
                            className="w-10 h-10 object-cover rounded border border-amber-900 bg-gray-950 mx-auto"
                            style={{ imageRendering: 'pixelated' }}
                            title="Green = matching pixels · Red = mismatching pixels"
                          />
                        ) : <span className="text-gray-700">—</span>}
                      </td>
                      {/* Similarity score */}
                      <td className="py-1.5 px-1 text-right">
                        {r.similarity != null ? (
                          <span className={`font-semibold ${
                            r.similarity >= SIMILARITY_THRESHOLD ? 'text-green-400' : 'text-red-400'
                          }`}>
                            {r.similarity.toFixed(1)}%
                          </span>
                        ) : <span className="text-gray-600">—</span>}
                      </td>
                      <td className="py-1.5 pl-2 text-red-400 text-[10px] max-w-[12rem] truncate" title={r.error}>
                        {r.error ?? ''}
                      </td>
                      <td className="py-1.5 pl-1 text-right whitespace-nowrap">
                        <button
                          onClick={() => {
                            setTargetId(r.targetId)
                            setFormat(r.format)
                            setDecimEnabled(r.decimEnabled)
                            if (r.decimEnabled) setTargetTris(r.targetTriangles)
                            setAtlasEnabled(r.atlasEnabled)
                            setAtlasRes(r.atlasResolution)
                            setTimeout(() => runAnalysis(undefined, r.format), 50)
                          }}
                          disabled={isRunning || isRunningCombos}
                          title={`Run full analysis: ${r.targetLabel} × ${r.format}, ${r.meshCombine}, ${r.decimEnabled ? r.targetTriangles + ' tris' : 'no decim'}, atlas ${r.atlasEnabled ? r.atlasResolution : 'off'}`}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-gray-700 hover:bg-gray-600 text-gray-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Guidance card */}
        {!liveStats && !isRunning && comboResults.length === 0 && (
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 text-sm text-gray-400 space-y-2">
            <p className="font-semibold text-gray-300">How to use</p>
            <ol className="list-decimal list-inside space-y-1 text-xs">
              <li>Paste an avatar ID or click <span className="text-white font-semibold">Load Repro</span> to load the known broken avatar into the editor.</li>
              <li>Select the export target and format, then click <span className="text-white font-semibold">Run Analysis</span> to inspect pipeline steps + texture maps.</li>
              <li>Click <span className="text-white font-semibold">Matrix ▼</span> to configure which targets, formats, mesh combine modes, decimation presets, and atlas resolutions to sweep.</li>
              <li>Click <span className="text-white font-semibold">Test Matrix</span> to run every configured combination — each result shows a rendered snapshot, pixel diff overlay, and similarity % vs the editor goal.</li>
              <li>Use <span className="text-white font-semibold">Inspect</span> to deep-dive any failing row: it applies that row&apos;s processing settings and runs a full pipeline analysis.</li>
              <li>The <span className="text-white font-semibold">Texture Maps</span> panel shows per-mesh diffuse/normal/emissive/ORM thumbnails — a blank or wrong thumbnail indicates a scrambled texture.</li>
            </ol>
            <p className="text-xs text-gray-500">
              Tip: for FBX/USDZ the right panel shows the pre-serialization Three.js scene (last pipeline step).
              If textures look correct there but are wrong in the imported file, the bug is in the serializer, not the pipeline.
            </p>
          </div>
        )}

        </> /* end quality tab */
        )}
      </div>
    </div>
  )
}
