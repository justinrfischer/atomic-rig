/**
 * Mesh Decimator Formatter
 *
 * Reduces triangle count using meshoptimizer's MeshoptSimplifier wasm module.
 * Runs after meshCombiner (fewer meshes = faster decimation).
 * Skips when processing.decimation.enabled is false.
 *
 * Safety guarantee: MeshoptSimplifier.simplify() returns a new index buffer
 * referencing a subset of original vertices — it does NOT reorder or delete
 * vertex data. skinIndex and skinWeight BufferAttributes embedded by the
 * combiner therefore survive decimation intact.
 */

import * as THREE from 'three'
import type { ComponentFormatter, ExportComponent, FormatterContext } from '../exportFormatter'

// ---------------------------------------------------------------------------
// Lazy wasm init — cached so the module loads only once per session
// ---------------------------------------------------------------------------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _meshoptReady: Promise<void> | null = null
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _meshoptSimplifier: any | null = null

export function initMeshopt(): Promise<void> {
  if (_meshoptReady) return _meshoptReady
  _meshoptReady = import('meshoptimizer').then(async (mod) => {
    const { MeshoptSimplifier } = mod
    await MeshoptSimplifier.ready
    _meshoptSimplifier = MeshoptSimplifier
  })
  return _meshoptReady
}

export function isMeshoptReady(): boolean {
  return _meshoptSimplifier !== null
}

// ---------------------------------------------------------------------------
// Formatter
// ---------------------------------------------------------------------------

export const decimateMeshes: ComponentFormatter = {
  name: 'decimateMeshes',
  description: 'Reduces triangle count using meshoptimizer MeshoptSimplifier.',

  apply(component) {
    return component
  },

  applyAll(components, context): ExportComponent[] {
    const { enabled, targetTriangles } = context.processing.decimation
    if (!enabled) return components

    if (!_meshoptSimplifier) {
      context.meta.warnings.push(
        'decimateMeshes: meshoptimizer not ready — skipping decimation. Call initMeshopt() before export.'
      )
      return components
    }

    const resolvedTarget =
      targetTriangles > 0 ? targetTriangles : context.target.limits.triangles

    // Compute total bit triangle count for proportional budgeting
    const bitComponents = components.filter((c) => c.id !== 'skeleton')
    const totalBitTris = bitComponents.reduce((sum, c) => {
      const idx = c.mesh.geometry.index
      return sum + (idx ? idx.count / 3 : (c.mesh.geometry.attributes.position?.count ?? 0) / 3)
    }, 0)

    return components.map((comp) => {
      if (comp.id === 'skeleton') return comp

      const geom = comp.mesh.geometry
      const position = geom.attributes.position
      if (!position) return comp

      const posArray = new Float32Array(position.array)
      const indexArray = geom.index
        ? new Uint32Array(geom.index.array)
        : buildSequentialIndex(position.count)

      const currentTris = indexArray.length / 3
      const ratio = totalBitTris > 0 ? currentTris / totalBitTris : 1
      const meshTarget = Math.max(4, Math.floor(resolvedTarget * ratio))

      try {
        const [simplifiedIndex] = _meshoptSimplifier.simplify(
          indexArray,
          posArray,
          position.itemSize,
          meshTarget * 3,
          0.01 // error threshold
        )

        if (!simplifiedIndex || simplifiedIndex.length === 0) {
          context.meta.warnings.push(
            `decimateMeshes: simplify returned 0 triangles for "${comp.id}" — keeping original`
          )
          return comp
        }

        const newGeom = geom.clone()
        newGeom.setIndex(new THREE.BufferAttribute(new Uint32Array(simplifiedIndex), 1))

        // Create a standalone proxy mesh with the decimated geometry.
        // Use new THREE.Mesh (not .clone()) so we can set the world matrix
        // explicitly — .clone() copies local position/rotation/scale, and
        // without a parent updateMatrixWorld() would produce an incorrect
        // matrixWorld (local-only transform instead of the full bone chain).
        comp.mesh.updateMatrixWorld(true)
        const newMesh = new THREE.Mesh(newGeom, comp.mesh.material)
        newMesh.name = comp.mesh.name
        newMesh.userData = { ...comp.mesh.userData }
        // Copy the live world matrix directly so bakeWorldTransformIntoGeometry
        // (called by rigidSkinMesh later) applies the correct world transform.
        newMesh.matrix.copy(comp.mesh.matrixWorld)
        newMesh.matrixWorld.copy(comp.mesh.matrixWorld)
        newMesh.matrixAutoUpdate = false
        newMesh.matrixWorldNeedsUpdate = false

        return { ...comp, mesh: newMesh }
      } catch (e) {
        context.meta.warnings.push(
          `decimateMeshes: failed on "${comp.id}" — ${e instanceof Error ? e.message : String(e)}`
        )
        return comp
      }
    })
  },
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildSequentialIndex(count: number): Uint32Array {
  const arr = new Uint32Array(count)
  for (let i = 0; i < count; i++) arr[i] = i
  return arr
}
