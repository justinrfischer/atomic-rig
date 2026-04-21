'use client'

/**
 * GLB Export Debug Tool
 *
 * Visual test harness for the decimation + texture atlas pipeline.
 * Drop any GLB bit file to compare:
 *   A) Original mesh (full resolution)
 *   B) Decimated only
 *   C) Decimated + Atlas
 *
 * Use this tool to verify:
 *  - Decimation is reducing triangles as expected
 *  - UV checker grid aligns the same way on original vs decimated
 *  - Atlas UV remapping keeps textures in the right tile
 *  - Wireframe shows no degenerate triangles after decimation
 *
 * Route: /test-export-debug
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { initMeshopt, decimateMeshes } from '@/lib/formatters/meshDecimator'
import { buildTextureAtlas } from '@/lib/formatters/textureAtlas'
import type { ExportComponent, FormatterContext, FormatterMeta } from '@/lib/exportFormatter'
import type { ExportProcessingOptions } from '@/lib/exportProcessingOptions'
import type { SkeletonData } from '@/lib/skeletonLoader'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface PanelStats {
  triangles: number
  vertices: number
  materialCount: number
  meshCount: number
  uvMin: [number, number]
  uvMax: [number, number]
  uvInRange: boolean
  warnings: string[]
}

interface PipelineResult {
  label: string
  components: ExportComponent[]
  stats: PanelStats
}

type DisplayMode = 'textured' | 'wireframe' | 'uv-checker' | 'uv-checker-wireframe'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function countTriangles(geom: THREE.BufferGeometry): number {
  if (geom.index) return geom.index.count / 3
  const pos = geom.attributes.position
  return pos ? pos.count / 3 : 0
}

function getUVBounds(geom: THREE.BufferGeometry): { min: [number, number]; max: [number, number] } {
  const uv = geom.attributes.uv
  if (!uv) return { min: [0, 0], max: [1, 1] }
  let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i)
    if (u < minU) minU = u
    if (u > maxU) maxU = u
    if (v < minV) minV = v
    if (v > maxV) maxV = v
  }
  return {
    min: [parseFloat(minU.toFixed(4)), parseFloat(minV.toFixed(4))],
    max: [parseFloat(maxU.toFixed(4)), parseFloat(maxV.toFixed(4))],
  }
}

function buildPanelStats(components: ExportComponent[], warnings: string[]): PanelStats {
  let tris = 0, verts = 0, meshCount = 0
  const mats = new Set<string>()
  let uvMinU = Infinity, uvMinV = Infinity, uvMaxU = -Infinity, uvMaxV = -Infinity

  for (const c of components) {
    const geom = c.mesh.geometry
    tris += countTriangles(geom)
    verts += geom.attributes.position?.count ?? 0
    meshCount++
    const mArray = Array.isArray(c.mesh.material) ? c.mesh.material : [c.mesh.material]
    mArray.forEach((m) => m && mats.add(m.uuid))
    const { min, max } = getUVBounds(geom)
    if (min[0] < uvMinU) uvMinU = min[0]
    if (min[1] < uvMinV) uvMinV = min[1]
    if (max[0] > uvMaxU) uvMaxU = max[0]
    if (max[1] > uvMaxV) uvMaxV = max[1]
  }

  const uvMin: [number, number] = [uvMinU === Infinity ? 0 : uvMinU, uvMinV === Infinity ? 0 : uvMinV]
  const uvMax: [number, number] = [uvMaxU === -Infinity ? 1 : uvMaxU, uvMaxV === -Infinity ? 1 : uvMaxV]
  const uvInRange = uvMin[0] >= -0.001 && uvMin[1] >= -0.001 && uvMax[0] <= 1.001 && uvMax[1] <= 1.001

  return {
    triangles: Math.round(tris),
    vertices: verts,
    materialCount: mats.size,
    meshCount,
    uvMin,
    uvMax,
    uvInRange,
    warnings,
  }
}

/** Procedural UV checker texture — alternating coloured squares */
function createUVCheckerTexture(size = 512): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const tiles = 8
  const tileSize = size / tiles
  for (let x = 0; x < tiles; x++) {
    for (let y = 0; y < tiles; y++) {
      const even = (x + y) % 2 === 0
      ctx.fillStyle = even ? '#e06000' : '#602090'
      ctx.fillRect(x * tileSize, y * tileSize, tileSize, tileSize)
      if (even) {
        ctx.fillStyle = 'rgba(255,255,255,0.7)'
        ctx.font = `${tileSize * 0.3}px monospace`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(`${x},${y}`, x * tileSize + tileSize / 2, y * tileSize + tileSize / 2)
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

/** Render a 2D UV layout map onto a canvas element */
function renderUVLayout(geom: THREE.BufferGeometry, canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  const W = canvas.width, H = canvas.height
  ctx.fillStyle = '#111'
  ctx.fillRect(0, 0, W, H)

  // Draw 0–1 boundary
  ctx.strokeStyle = '#666'
  ctx.lineWidth = 1
  ctx.strokeRect(0, 0, W, H)

  const uv = geom.attributes.uv
  if (!uv) return

  const idx = geom.index
  ctx.strokeStyle = 'rgba(0,200,255,0.5)'
  ctx.lineWidth = 0.5
  ctx.beginPath()

  const drawTriangle = (i0: number, i1: number, i2: number) => {
    const u0 = uv.getX(i0) * W, v0 = (1 - uv.getY(i0)) * H
    const u1 = uv.getX(i1) * W, v1 = (1 - uv.getY(i1)) * H
    const u2 = uv.getX(i2) * W, v2 = (1 - uv.getY(i2)) * H
    ctx.moveTo(u0, v0)
    ctx.lineTo(u1, v1)
    ctx.lineTo(u2, v2)
    ctx.lineTo(u0, v0)
  }

  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      drawTriangle(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2))
    }
  } else {
    for (let i = 0; i < (uv.count / 3); i++) {
      drawTriangle(i * 3, i * 3 + 1, i * 3 + 2)
    }
  }
  ctx.stroke()
}

// ---------------------------------------------------------------------------
// Three.js panel hook
// ---------------------------------------------------------------------------

function useThreePanel(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  components: ExportComponent[] | null,
  displayMode: DisplayMode,
  uvChecker: THREE.Texture | null,
  linkedControls?: React.MutableRefObject<OrbitControls | null>
) {
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const frameRef = useRef<number>(0)
  const sceneRef = useRef<THREE.Scene>(new THREE.Scene())

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !components) return

    // Clean up previous renderer
    if (rendererRef.current) {
      rendererRef.current.dispose()
      cancelAnimationFrame(frameRef.current)
    }

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    rendererRef.current = renderer

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x1a1a2e)
    sceneRef.current = scene

    // Lights
    const ambient = new THREE.AmbientLight(0xffffff, 0.6)
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.2)
    dirLight.position.set(2, 4, 3)
    scene.add(ambient, dirLight)

    // Grid helper
    const grid = new THREE.GridHelper(2, 10, 0x334455, 0x334455)
    scene.add(grid)

    // Camera
    const camera = new THREE.PerspectiveCamera(50, canvas.clientWidth / canvas.clientHeight, 0.001, 100)
    camera.position.set(0, 1, 1.5)

    // Controls — share target if linked
    const controls = new OrbitControls(camera, canvas)
    controls.target.set(0, 0.8, 0)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controlsRef.current = controls

    // Sync target position from linked controls if provided
    if (linkedControls?.current) {
      controls.target.copy(linkedControls.current.target)
      camera.position.copy(linkedControls.current.object.position)
      controls.update()
    }

    // Add meshes
    const isWireframe = displayMode === 'wireframe' || displayMode === 'uv-checker-wireframe'
    const showUVChecker = displayMode === 'uv-checker' || displayMode === 'uv-checker-wireframe'
    const checkerMat = uvChecker ? new THREE.MeshLambertMaterial({ map: uvChecker }) : null

    for (const comp of components) {
      const geom = comp.mesh.geometry

      if (isWireframe) {
        const wireMat = new THREE.MeshBasicMaterial({
          color: 0x00ddff,
          wireframe: true,
          transparent: true,
          opacity: 0.8,
        })
        const mesh = new THREE.Mesh(geom, wireMat)
        mesh.matrixAutoUpdate = false
        mesh.matrix.copy(comp.mesh.matrixWorld)
        mesh.matrixWorldNeedsUpdate = true
        scene.add(mesh)

        if (showUVChecker && checkerMat) {
          const solidMesh = new THREE.Mesh(geom, checkerMat)
          solidMesh.matrixAutoUpdate = false
          solidMesh.matrix.copy(comp.mesh.matrixWorld)
          solidMesh.matrixWorldNeedsUpdate = true
          scene.add(solidMesh)
        }
      } else {
        const mat = showUVChecker && checkerMat
          ? checkerMat
          : (comp.mesh.material as THREE.Material | THREE.Material[])
        const mesh = new THREE.Mesh(geom, mat)
        mesh.matrixAutoUpdate = false
        mesh.matrix.copy(comp.mesh.matrixWorld)
        mesh.matrixWorldNeedsUpdate = true
        scene.add(mesh)
      }
    }

    // Fit camera to bounding sphere
    const box = new THREE.Box3().setFromObject(scene)
    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3()).length()
    if (size > 0) {
      camera.position.set(center.x, center.y + size * 0.3, center.z + size * 1.1)
      controls.target.copy(center)
      controls.update()
    }

    const animate = () => {
      frameRef.current = requestAnimationFrame(animate)
      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(frameRef.current)
      controls.dispose()
      renderer.dispose()
    }
  }, [canvasRef, components, displayMode, uvChecker, linkedControls])

  return controlsRef
}

// ---------------------------------------------------------------------------
// Three Panel component
// ---------------------------------------------------------------------------

interface ThreePanelProps {
  label: string
  subtitle: string
  components: ExportComponent[] | null
  stats: PanelStats | null
  displayMode: DisplayMode
  uvChecker: THREE.Texture | null
  showUVMap?: boolean
  reductionFrom?: number
}

function ThreePanel({ label, subtitle, components, stats, displayMode, uvChecker, showUVMap, reductionFrom }: ThreePanelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const uvCanvasRef = useRef<HTMLCanvasElement>(null)

  useThreePanel(canvasRef, components, displayMode, uvChecker)

  // Render UV map whenever components change
  useEffect(() => {
    if (!showUVMap || !uvCanvasRef.current || !components || components.length === 0) return
    const canvas = uvCanvasRef.current
    const geom = components[0].mesh.geometry
    renderUVLayout(geom, canvas)
  }, [showUVMap, components])

  const reduction = reductionFrom && stats ? ((reductionFrom - stats.triangles) / reductionFrom) * 100 : null

  return (
    <div className="flex flex-col bg-gray-900 border border-gray-800 rounded-lg overflow-hidden min-w-0">
      {/* Header */}
      <div className="px-3 py-2 bg-gray-800 border-b border-gray-700">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-white text-sm">{label}</span>
          {reduction !== null && (
            <span className="text-xs font-mono text-green-400">-{reduction.toFixed(1)}% tris</span>
          )}
        </div>
        <span className="text-xs text-gray-400">{subtitle}</span>
      </div>

      {/* 3D Viewport */}
      <div className="relative bg-gray-950" style={{ height: '320px' }}>
        {components ? (
          <canvas
            ref={canvasRef}
            className="w-full h-full block"
            style={{ width: '100%', height: '100%' }}
          />
        ) : (
          <div className="flex items-center justify-center h-full text-gray-600 text-sm">
            Load a GLB file to preview
          </div>
        )}
      </div>

      {/* UV Layout map */}
      {showUVMap && (
        <div className="px-3 py-2 border-t border-gray-800">
          <div className="text-xs text-gray-500 mb-1 font-medium">UV Layout (mesh 0)</div>
          <canvas
            ref={uvCanvasRef}
            width={200}
            height={200}
            className="border border-gray-700 rounded"
            style={{ width: '100%', maxWidth: '200px', height: 'auto' }}
          />
        </div>
      )}

      {/* Stats */}
      {stats ? (
        <div className="px-3 py-2 border-t border-gray-800 space-y-1">
          <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs font-mono">
            <span className="text-gray-300">
              <span className="text-gray-500">tris </span>{stats.triangles.toLocaleString()}
            </span>
            <span className="text-gray-300">
              <span className="text-gray-500">verts </span>{stats.vertices.toLocaleString()}
            </span>
            <span className="text-gray-300">
              <span className="text-gray-500">meshes </span>{stats.meshCount}
            </span>
            <span className="text-gray-300">
              <span className="text-gray-500">mats </span>{stats.materialCount}
            </span>
          </div>
          <div className="text-xs font-mono">
            <span className="text-gray-500">uv U </span>
            <span className="text-gray-300">[{stats.uvMin[0]}, {stats.uvMax[0]}]</span>
            <span className="text-gray-500 ml-2">V </span>
            <span className="text-gray-300">[{stats.uvMin[1]}, {stats.uvMax[1]}]</span>
            {!stats.uvInRange && (
              <span className="ml-2 text-amber-400">⚠ out-of-range</span>
            )}
          </div>
          {stats.warnings.length > 0 && (
            <div className="mt-1 space-y-0.5">
              {stats.warnings.map((w, i) => (
                <div key={i} className="text-xs text-amber-300 bg-amber-950/50 px-2 py-0.5 rounded">
                  ⚠ {w}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="px-3 py-2 border-t border-gray-800 text-xs text-gray-600">no data</div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function ExportDebugPage() {
  const [isDragging, setIsDragging] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [results, setResults] = useState<PipelineResult[]>([])
  const [displayMode, setDisplayMode] = useState<DisplayMode>('textured')
  const [showUVMap, setShowUVMap] = useState(false)
  const [meshoptReady, setMeshoptReady] = useState(false)
  const [log, setLog] = useState<string[]>([])
  const [uvCheckerTex, setUVCheckerTex] = useState<THREE.Texture | null>(null)

  // Settings
  const [decimEnabled, setDecimEnabled] = useState(true)
  const [targetTris, setTargetTris] = useState(3000)
  const [atlasEnabled, setAtlasEnabled] = useState(true)
  const [atlasRes, setAtlasRes] = useState<512 | 1024 | 2048 | 4096>(512)
  const [combineMode, setCombineMode] = useState<'full' | 'per-material' | 'per-bit'>('per-bit')

  const addLog = useCallback((msg: string) => {
    setLog((prev) => [...prev.slice(-49), `[${new Date().toTimeString().slice(0, 8)}] ${msg}`])
  }, [])

  // Init meshopt on mount
  useEffect(() => {
    initMeshopt().then(() => {
      setMeshoptReady(true)
      addLog('meshoptimizer WASM ready')
    }).catch((e) => addLog(`meshopt init failed: ${e}`))
  }, [addLog])

  // Create UV checker texture on client side
  useEffect(() => {
    setUVCheckerTex(createUVCheckerTexture())
  }, [])

  const makeContext = useCallback((components: ExportComponent[], warnings: string[]): FormatterContext => {
    const meta: FormatterMeta = {
      estimatedTriangles: 0,
      estimatedBones: 0,
      skinnedMeshCount: 0,
      staticMeshCount: 0,
      materialCount: 0,
      warnings,
    }
    const processing: ExportProcessingOptions = {
      meshCombining: combineMode,
      decimation: { enabled: decimEnabled, targetTriangles: targetTris },
      atlasing: { enabled: atlasEnabled, resolution: atlasRes },
    }
    const stubSkeletonData: SkeletonData = {
      bones: {},
      boneNames: [],
      rootBone: null,
      meshUrl: '',
      animations: [],
    }
    return {
      target: {
        id: 'debug',
        label: 'Debug',
        limits: { triangles: targetTris, bones: 200, skinnedMeshes: 16, materials: 16 },
      },
      avatarName: 'debug',
      allComponents: components,
      skeletonData: stubSkeletonData,
      meta,
      processing,
    }
  }, [combineMode, decimEnabled, targetTris, atlasEnabled, atlasRes])

  const processGLB = useCallback(async (buffer: ArrayBuffer, name: string) => {
    setIsProcessing(true)
    setResults([])
    setFileName(name)
    addLog(`Loading ${name} (${(buffer.byteLength / 1024).toFixed(1)} KB)`)

    try {
      // Load GLB
      const loader = new GLTFLoader()
      const gltf = await new Promise<GLTF>((resolve, reject) => {
        loader.parse(buffer, '', (g) => resolve(g), reject)
      })

      addLog(`GLTF loaded — scene children: ${gltf.scene.children.length}`)

      // Extract all static meshes into ExportcomponentS
      const rawComponents: ExportComponent[] = []
      let meshIdx = 0
      gltf.scene.traverse((obj) => {
        const m = obj as THREE.Mesh
        if (m.isMesh && !(m as unknown as THREE.SkinnedMesh).isSkinnedMesh) {
          m.updateMatrixWorld(true)
          rawComponents.push({
            id: `mesh_${meshIdx++}`,
            boneName: null,
            mesh: m,
            originalName: m.name || `mesh_${meshIdx}`,
          })
        }
      })

      if (rawComponents.length === 0) {
        addLog('No static meshes found in file. Try a bit GLB that uses standard Mesh objects.')
        setIsProcessing(false)
        return
      }
      addLog(`Found ${rawComponents.length} mesh(es)`)

      // --- Panel A: Original ---
      const origWarnings: string[] = []
      const origStats = buildPanelStats(rawComponents, origWarnings)
      addLog(`Original: ${origStats.triangles.toLocaleString()} tris, ${origStats.materialCount} materials`)

      // --- Panel B: Decimated ---
      const decimWarnings: string[] = []
      const decimCtx = makeContext(rawComponents, decimWarnings)
      const decimComponents = decimateMeshes.applyAll!(rawComponents, decimCtx)
      const decimStats = buildPanelStats(decimComponents, [...decimWarnings, ...decimCtx.meta.warnings])
      addLog(`Decimated: ${decimStats.triangles.toLocaleString()} tris (${decimCtx.meta.warnings.length} warnings)`)

      // --- Panel C: Decimated + Atlas ---
      const atlasWarnings: string[] = []
      const atlasCtx = makeContext(decimComponents, atlasWarnings)
      const atlasComponents = buildTextureAtlas.applyAll!(decimComponents, atlasCtx)
      const atlasStats = buildPanelStats(atlasComponents, [...atlasWarnings, ...atlasCtx.meta.warnings])
      addLog(`Atlas: ${atlasStats.materialCount} material(s) → 1 atlas (${atlasCtx.meta.warnings.length} warnings)`)

      setResults([
        { label: 'A — Original', components: rawComponents, stats: origStats },
        { label: 'B — Decimated', components: decimComponents, stats: decimStats },
        { label: 'C — Decimated + Atlas', components: atlasComponents, stats: atlasStats },
      ])

      addLog('Pipeline complete.')
    } catch (e) {
      addLog(`ERROR: ${e instanceof Error ? e.message : String(e)}`)
    }

    setIsProcessing(false)
  }, [makeContext, addLog])

  const handleFile = useCallback((file: File) => {
    if (!file.name.endsWith('.glb') && !file.name.endsWith('.gltf')) {
      addLog(`Unsupported file type: ${file.name}`)
      return
    }
    file.arrayBuffer().then((buf) => processGLB(buf, file.name))
  }, [processGLB, addLog])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFile(file)
  }, [handleFile])

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
  }, [handleFile])

  const rerun = useCallback(() => {
    // Trigger re-run message — user needs to re-drop the file to apply new settings
    addLog('Settings changed — drop the file again to re-run with new settings')
  }, [addLog])

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      {/* Page header */}
      <div className="border-b border-gray-800 px-6 py-4">
        <div className="flex items-center gap-3 mb-1">
          <h1 className="text-xl font-bold">GLB Export Debug Tool</h1>
          <span className="text-xs bg-amber-900 text-amber-300 px-2 py-0.5 rounded">dev only</span>
          {!meshoptReady && (
            <span className="text-xs bg-gray-800 text-gray-400 px-2 py-0.5 rounded animate-pulse">
              Loading meshoptimizer…
            </span>
          )}
        </div>
        <p className="text-sm text-gray-400">
          Drop a GLB bit file to compare original vs decimated vs atlas — verify texture alignment and triangle reduction.
        </p>
      </div>

      <div className="px-6 py-4 space-y-4">
        {/* Settings + Drop Zone row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Settings */}
          <div className="bg-gray-900 border border-gray-800 rounded-lg p-4 space-y-4">
            <h2 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">Pipeline Settings</h2>

            {/* Decimation */}
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={decimEnabled}
                    onChange={(e) => { setDecimEnabled(e.target.checked); rerun() }}
                    className="w-4 h-4 accent-blue-500"
                  />
                  <span className="text-gray-200">Decimation</span>
                </label>
              </div>
              <div className="flex items-center gap-2 pl-6">
                <label className="text-xs text-gray-400 w-28">Target triangles</label>
                <input
                  type="number"
                  value={targetTris}
                  onChange={(e) => { setTargetTris(Math.max(4, parseInt(e.target.value) || 4)); rerun() }}
                  disabled={!decimEnabled}
                  className="w-24 px-2 py-1 bg-gray-800 border border-gray-700 rounded text-sm text-white disabled:opacity-40"
                  step={500}
                  min={4}
                />
                <span className="text-xs text-gray-500">(budget across all meshes)</span>
              </div>
            </div>

            {/* Atlas */}
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={atlasEnabled}
                    onChange={(e) => { setAtlasEnabled(e.target.checked); rerun() }}
                    className="w-4 h-4 accent-blue-500"
                  />
                  <span className="text-gray-200">Texture Atlas</span>
                </label>
              </div>
              <div className="flex items-center gap-2 pl-6">
                <label className="text-xs text-gray-400 w-28">Resolution</label>
                <select
                  value={atlasRes}
                  onChange={(e) => { setAtlasRes(parseInt(e.target.value) as 512 | 1024 | 2048 | 4096); rerun() }}
                  disabled={!atlasEnabled}
                  className="px-2 py-1 bg-gray-800 border border-gray-700 rounded text-sm text-white disabled:opacity-40"
                >
                  <option value={512}>512 × 512</option>
                  <option value={1024}>1024 × 1024</option>
                  <option value={2048}>2048 × 2048</option>
                  <option value={4096}>4096 × 4096</option>
                </select>
              </div>
            </div>

            {/* Combine mode */}
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-400 w-28">Combine mode</label>
              <select
                value={combineMode}
                onChange={(e) => { setCombineMode(e.target.value as typeof combineMode); rerun() }}
                className="px-2 py-1 bg-gray-800 border border-gray-700 rounded text-sm text-white"
              >
                <option value="per-bit">per-bit (no combining)</option>
                <option value="per-material">per-material</option>
                <option value="full">full (requires atlas)</option>
              </select>
            </div>

            {/* Display mode */}
            <div className="pt-2 border-t border-gray-800 space-y-2">
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Viewport Display</h3>
              <div className="grid grid-cols-2 gap-1">
                {(['textured', 'wireframe', 'uv-checker', 'uv-checker-wireframe'] as DisplayMode[]).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setDisplayMode(mode)}
                    className={`text-xs px-3 py-1.5 rounded border transition-colors ${
                      displayMode === mode
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-gray-800 border-gray-700 text-gray-300 hover:border-gray-500'
                    }`}
                  >
                    {mode === 'textured' ? 'Textured' :
                     mode === 'wireframe' ? 'Wireframe' :
                     mode === 'uv-checker' ? 'UV Checker' : 'UV + Wireframe'}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs cursor-pointer mt-1">
                <input
                  type="checkbox"
                  checked={showUVMap}
                  onChange={(e) => setShowUVMap(e.target.checked)}
                  className="w-3.5 h-3.5 accent-blue-500"
                />
                <span className="text-gray-400">Show 2D UV map below each panel</span>
              </label>
            </div>
          </div>

          {/* Drop Zone */}
          <div
            className={`flex flex-col items-center justify-center border-2 border-dashed rounded-lg p-8 transition-colors cursor-pointer ${
              isDragging
                ? 'border-blue-500 bg-blue-950/20'
                : 'border-gray-700 hover:border-gray-500 bg-gray-900'
            }`}
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => document.getElementById('glb-file-input')?.click()}
          >
            <input
              id="glb-file-input"
              type="file"
              accept=".glb,.gltf"
              className="hidden"
              onChange={handleFileInput}
            />
            <div className="text-4xl mb-3">📦</div>
            {isProcessing ? (
              <span className="text-blue-400 text-sm animate-pulse">Processing pipeline…</span>
            ) : fileName ? (
              <>
                <span className="text-green-400 text-sm font-medium">{fileName}</span>
                <span className="text-gray-500 text-xs mt-1">Drop a new file to reload</span>
              </>
            ) : (
              <>
                <span className="text-gray-300 text-sm font-medium">Drop a GLB file here</span>
                <span className="text-gray-500 text-xs mt-1">or click to browse</span>
                <span className="text-gray-600 text-xs mt-3">Tip: use any bit from public/bits/</span>
              </>
            )}
          </div>
        </div>

        {/* Pipeline Log */}
        {log.length > 0 && (
          <div className="bg-gray-900 border border-gray-800 rounded-lg p-3">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Pipeline Log</h2>
              <button
                onClick={() => setLog([])}
                className="text-xs text-gray-600 hover:text-gray-400"
              >
                clear
              </button>
            </div>
            <div className="font-mono text-xs space-y-0.5 max-h-32 overflow-y-auto">
              {log.map((line, i) => (
                <div
                  key={i}
                  className={line.includes('ERROR') ? 'text-red-400' : line.includes('warn') || line.includes('⚠') ? 'text-amber-400' : 'text-gray-400'}
                >
                  {line}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Three-panel comparison */}
        {results.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {results.map((result, i) => (
              <ThreePanel
                key={result.label}
                label={result.label}
                subtitle={
                  i === 0 ? 'unmodified geometry from file' :
                  i === 1 ? `meshoptimizer → ${targetTris.toLocaleString()} tri budget` :
                  `atlas ${atlasRes}px · ${result.stats.materialCount} mat`
                }
                components={result.components}
                stats={result.stats}
                displayMode={displayMode}
                uvChecker={uvCheckerTex}
                showUVMap={showUVMap}
                reductionFrom={i > 0 ? results[0].stats.triangles : undefined}
              />
            ))}
          </div>
        )}

        {/* Texture alignment hints */}
        {results.length > 0 && (
          <div className="bg-gray-900 border border-gray-800 rounded-lg p-4">
            <h2 className="text-sm font-semibold text-gray-300 mb-2">Texture Alignment Checklist</h2>
            <ul className="text-xs text-gray-400 space-y-1.5">
              <li className="flex items-start gap-2">
                <span className="text-blue-400 mt-0.5">→</span>
                <span>
                  <strong className="text-gray-300">UV Checker mode:</strong> Switch to "UV Checker" and verify that the
                  orange/purple grid aligns identically across panels A, B, and C. Any UV stretching or shift indicates
                  a remapping bug in the atlas formatter.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-blue-400 mt-0.5">→</span>
                <span>
                  <strong className="text-gray-300">UV range check:</strong> Panel C UVs should stay inside [0, 1].
                  Out-of-range UVs (shown in amber) indicate the atlas tile offset is being added incorrectly.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-blue-400 mt-0.5">→</span>
                <span>
                  <strong className="text-gray-300">Wireframe comparison:</strong> Switch to "Wireframe" and compare A vs B.
                  Triangle density should be visibly reduced in B with no degenerate (needle-thin) triangles.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-blue-400 mt-0.5">→</span>
                <span>
                  <strong className="text-gray-300">UV map (2D):</strong> Enable "Show 2D UV map" to see each mesh's UV layout.
                  After atlasing (panel C), all UVs should be packed into a sub-region of [0,1] × [0,1].
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-amber-400 mt-0.5">⚠</span>
                <span>
                  <strong className="text-gray-300">Known issue:</strong> If textures appear shifted after atlasing, check the
                  V-axis direction. GLTF textures have <code className="text-gray-300">flipY=false</code> (v=0 at top of image).
                  The atlas canvas bakes from top to bottom. The UV remap uses <code className="text-gray-300">vOffset = row/rows</code> which
                  places tile row 0 at UV v=0 (canvas top) — this is correct only when atlasTexture.flipY=false.
                </span>
              </li>
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
