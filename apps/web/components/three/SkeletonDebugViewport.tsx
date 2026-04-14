'use client'

/**
 * SkeletonDebugViewport
 *
 * Plain Three.js canvas rendering a pre-export vs post-export skeleton comparison.
 *
 *   preSnapshot  (white  #ffffff) — the skeleton state before export transforms
 *   postSnapshot (cyan   #00cccc) — the skeleton state after export transforms
 *
 * High-drift joints (where pre→post delta exceeds threshold) are marked with
 * red spheres on the post-export skeleton.  Hover shows bone name + delta values.
 *
 * Camera sync: isLeader viewport auto-fits and writes to sharedControlsRef.
 * Follower mirrors the leader camera every frame.
 */

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { BoneSnapshot, BoneDelta } from '@/lib/skeletonDebug'

// ---------------------------------------------------------------------------
// Geometry builders
// ---------------------------------------------------------------------------

function buildSkeletonLines(
  snapshots: BoneSnapshot[],
  color: THREE.ColorRepresentation
): THREE.LineSegments {
  const posMap = new Map<string, THREE.Vector3>(
    snapshots.map((s) => [s.boneName, s.worldPosition.clone()])
  )
  const positions: number[] = []
  for (const s of snapshots) {
    if (s.parentName !== null && posMap.has(s.parentName)) {
      const parent = posMap.get(s.parentName)!
      positions.push(
        parent.x, parent.y, parent.z,
        s.worldPosition.x, s.worldPosition.y, s.worldPosition.z
      )
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color }))
}

const X_AXIS = new THREE.Vector3(1, 0, 0)
const Y_AXIS = new THREE.Vector3(0, 1, 0)
const Z_AXIS = new THREE.Vector3(0, 0, 1)
const GIZMO_LEN = 0.05

function buildAxisGizmos(snapshots: BoneSnapshot[]): THREE.LineSegments {
  const positions: number[] = []
  const colors: number[] = []
  const _vx = new THREE.Vector3()
  const _vy = new THREE.Vector3()
  const _vz = new THREE.Vector3()
  for (const s of snapshots) {
    const p = s.worldPosition
    _vx.copy(X_AXIS).applyQuaternion(s.worldQuaternion).multiplyScalar(GIZMO_LEN).add(p)
    _vy.copy(Y_AXIS).applyQuaternion(s.worldQuaternion).multiplyScalar(GIZMO_LEN).add(p)
    _vz.copy(Z_AXIS).applyQuaternion(s.worldQuaternion).multiplyScalar(GIZMO_LEN).add(p)
    positions.push(p.x, p.y, p.z, _vx.x, _vx.y, _vx.z)
    colors.push(1, 0.27, 0.27, 1, 0.27, 0.27)
    positions.push(p.x, p.y, p.z, _vy.x, _vy.y, _vy.z)
    colors.push(0.27, 1, 0.27, 0.27, 1, 0.27)
    positions.push(p.x, p.y, p.z, _vz.x, _vz.y, _vz.z)
    colors.push(0.27, 0.27, 1, 0.27, 0.27, 1)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true }))
}

const SPHERE_GEO = new THREE.SphereGeometry(0.008, 6, 4)

function buildJointSpheres(
  snapshots: BoneSnapshot[],
  deltasMap: Map<string, BoneDelta> | null,
  defaultColor: THREE.ColorRepresentation
): THREE.Group {
  const group = new THREE.Group()
  for (const s of snapshots) {
    const delta = deltasMap?.get(s.boneName)
    const mesh = new THREE.Mesh(
      SPHERE_GEO,
      new THREE.MeshBasicMaterial({ color: delta?.isHighDrift ? 0xff3333 : defaultColor })
    )
    mesh.position.copy(s.worldPosition)
    mesh.userData.boneName = s.boneName
    mesh.userData.delta = delta ?? null
    group.add(mesh)
  }
  return group
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export type ViewportShowMode = 'pre' | 'post' | 'both'

export interface SkeletonDebugViewportProps {
  label: string
  /** Pre-export snapshot — rendered white */
  preSnapshot: BoneSnapshot[] | null
  /** Post-export snapshot — rendered cyan */
  postSnapshot: BoneSnapshot[] | null
  /**
   * Deltas for the post-export snapshot (pre→post).
   * Used to mark high-drift joints with red spheres.
   * Null = no markers (pre-export viewport, which is the ground truth).
   */
  deltasMap: Map<string, BoneDelta> | null
  /** Which time-point(s) to render */
  shownMode: ViewportShowMode
  sharedControlsRef: React.MutableRefObject<OrbitControls | null>
  isLeader: boolean
  /** Legend label for the white (pre-export) skeleton. Defaults to "Pre Export". */
  preLabel?: string
  /** Legend label for the cyan (post-export) skeleton. Defaults to "Post Export". */
  postLabel?: string
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function SkeletonDebugViewport({
  label,
  preSnapshot,
  postSnapshot,
  deltasMap,
  shownMode,
  sharedControlsRef,
  isLeader,
  preLabel = 'Pre Export',
  postLabel = 'Post Export',
}: SkeletonDebugViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hoverRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const hasPre = preSnapshot && preSnapshot.length > 0
    const hasPost = postSnapshot && postSnapshot.length > 0
    if (!hasPre && !hasPost) return

    // -----------------------------------------------------------------------
    // Renderer
    // -----------------------------------------------------------------------
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    renderer.outputColorSpace = THREE.SRGBColorSpace

    const threeScene = new THREE.Scene()
    threeScene.background = new THREE.Color(0x0d0d1a)
    threeScene.add(new THREE.GridHelper(3, 12, 0x223344, 0x1a2a36))

    // -----------------------------------------------------------------------
    // Build geometry
    // -----------------------------------------------------------------------
    const root = new THREE.Group()
    threeScene.add(root)

    const showPre = shownMode === 'pre' || shownMode === 'both'
    const showPost = shownMode === 'post' || shownMode === 'both'

    if (hasPre && showPre) {
      root.add(buildSkeletonLines(preSnapshot, 0xffffff))
      // Pre-export is the ground truth — no drift markers, dim white spheres
      root.add(buildJointSpheres(preSnapshot, null, 0x666666))
    }
    if (hasPost && showPost) {
      root.add(buildSkeletonLines(postSnapshot, 0x00cccc))
      // Post-export gets drift markers — red where bones moved too far
      root.add(buildJointSpheres(postSnapshot, deltasMap, 0x006666))
    }

    // Axis gizmos on whichever snapshot is primary
    const primarySnap = (hasPre && showPre) ? preSnapshot : (hasPost && showPost ? postSnapshot : null)
    if (primarySnap) root.add(buildAxisGizmos(primarySnap))

    // -----------------------------------------------------------------------
    // Camera + controls
    // -----------------------------------------------------------------------
    const camera = new THREE.PerspectiveCamera(50, canvas.clientWidth / Math.max(1, canvas.clientHeight), 0.001, 200)
    camera.position.set(0, 1.0, 2.0)
    const controls = new OrbitControls(camera, canvas)
    controls.target.set(0, 0.9, 0)
    controls.enableDamping = true
    controls.dampingFactor = 0.07

    if (isLeader) {
      const box = new THREE.Box3().setFromObject(root, true)
      if (!box.isEmpty()) {
        const center = box.getCenter(new THREE.Vector3())
        const diag = box.getSize(new THREE.Vector3()).length()
        camera.position.set(center.x, center.y + diag * 0.2, center.z + diag * 1.2)
        controls.target.copy(center)
      }
      controls.update()
      sharedControlsRef.current = controls
    } else {
      if (sharedControlsRef.current) {
        const leader = sharedControlsRef.current
        camera.position.copy(leader.object.position)
        camera.quaternion.copy((leader.object as THREE.Camera).quaternion)
        controls.target.copy(leader.target)
      }
      controls.update()
    }

    // -----------------------------------------------------------------------
    // Hover tooltip
    // -----------------------------------------------------------------------
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    const hitMeshes: THREE.Mesh[] = []
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.userData.boneName) hitMeshes.push(obj as THREE.Mesh)
    })

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(hitMeshes, false)
      const tooltip = hoverRef.current
      if (!tooltip) return
      if (hits.length > 0) {
        const hit = hits[0].object as THREE.Mesh
        const boneName = hit.userData.boneName as string
        const delta = hit.userData.delta as BoneDelta | null
        let html = `<span class="font-bold text-white">${boneName}</span>`
        if (delta) {
          html += `<br/><span class="text-gray-300">ΔPos ${(delta.worldPositionDeltaM * 1000).toFixed(2)}mm · ΔRot ${delta.worldRotationDeltaDeg.toFixed(2)}° · ΔScale ${delta.worldScaleDeltaPct.toFixed(2)}%</span>`
          if (delta.isHighDrift) html += `<br/><span class="text-red-400 font-semibold">HIGH DRIFT</span>`
        }
        tooltip.innerHTML = html
        tooltip.style.left = `${e.clientX - rect.left + 12}px`
        tooltip.style.top = `${e.clientY - rect.top - 8}px`
        tooltip.style.display = 'block'
      } else {
        tooltip.style.display = 'none'
      }
    }
    const onPointerLeave = () => { if (hoverRef.current) hoverRef.current.style.display = 'none' }
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerleave', onPointerLeave)

    // -----------------------------------------------------------------------
    // Render loop
    // -----------------------------------------------------------------------
    let rafId = 0
    const animate = () => {
      rafId = requestAnimationFrame(animate)
      if (!isLeader && sharedControlsRef.current) {
        const leader = sharedControlsRef.current
        camera.position.copy(leader.object.position)
        camera.quaternion.copy((leader.object as THREE.Camera).quaternion)
        camera.updateMatrixWorld()
        controls.target.copy(leader.target)
      } else {
        controls.update()
        if (isLeader) sharedControlsRef.current = controls
      }
      renderer.render(threeScene, camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(rafId)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      controls.dispose()
      renderer.dispose()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preSnapshot, postSnapshot, deltasMap, shownMode, isLeader])

  return (
    <div className="flex flex-col bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
      <div className="px-3 py-2 border-b border-gray-800 text-xs font-semibold text-gray-300">
        {label}
      </div>
      <div className="relative" style={{ height: 320 }}>
        {!preSnapshot && !postSnapshot && (
          <div className="absolute inset-0 flex items-center justify-center text-gray-600 text-sm">
            Run analysis to populate
          </div>
        )}
        <canvas ref={canvasRef} className="w-full h-full block" />
        <div
          ref={hoverRef}
          className="absolute pointer-events-none hidden bg-gray-900/90 border border-gray-700 rounded px-2 py-1 text-xs leading-relaxed max-w-[220px] z-10"
        />
      </div>
      <div className="px-3 py-1.5 flex items-center gap-4 text-[10px] text-gray-500 border-t border-gray-800 flex-wrap">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-0.5 bg-white" />
          {preLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-0.5 bg-cyan-400" />
          {postLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full bg-red-500" />
          High drift
        </span>
      </div>
    </div>
  )
}
