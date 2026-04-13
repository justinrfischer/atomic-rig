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
 *
 * Multi-group meshes (produced by meshCombiner 'full' mode): each geometry
 * group's index range is simplified independently and the results are
 * reassembled into a fresh flat index with corrected group offsets.  This
 * prevents meshopt from corrupting geometry.groups[].start / .count by
 * collapsing indices across group boundaries.
 *
 * UV-seam preservation: simplifyWithAttributes is used when available so that
 * UV discontinuities are treated as hard constraints.  Falls back to simplify
 * without attribute locking if the method is absent.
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

      const indexArray = geom.index
        ? new Uint32Array(geom.index.array)
        : buildSequentialIndex(position.count)

      const currentTris = indexArray.length / 3
      const ratio = totalBitTris > 0 ? currentTris / totalBitTris : 1
      const meshTarget = Math.max(4, Math.floor(resolvedTarget * ratio))

      // Extract a compact, tightly-packed Float32Array for positions once.
      // Three.js GLTFLoader can produce InterleavedBufferAttribute where
      // position.array is the *full* interleaved buffer (e.g. pos+normal+uv)
      // and position.itemSize is still 3.  Passing that raw array with stride
      // 3 to meshoptimizer triggers: assert(positions.length % stride == 0).
      const positionFlat = toCompactFloat32(position, 3)

      try {
        let simplifiedIndex: Uint32Array
        let newGroups: Array<{ start: number; count: number; materialIndex: number }> | undefined

        if (geom.groups.length > 1 && geom.index) {
          // ---------------------------------------------------------------
          // Multi-group mesh (produced by meshCombiner 'full' mode)
          // Simplify each group's index range independently so that group
          // boundaries are respected and geometry.groups stays valid.
          // ---------------------------------------------------------------
          const groupResults: Uint32Array[] = []
          const groupCounts: number[] = []

          for (const group of geom.groups) {
            const groupIndexCount = group.count
            const groupTris = groupIndexCount / 3
            // Proportion of the group within this mesh → fraction of mesh target
            const groupTarget = Math.max(4, Math.floor(meshTarget * (groupTris / currentTris)))

            const groupIndexSlice = indexArray.slice(group.start, group.start + groupIndexCount)

            const result = simplifyIndexArray(
              groupIndexSlice,
              positionFlat,
              3,
              groupTarget * 3,
              geom
            )
            groupResults.push(result)
            groupCounts.push(result.length)
          }

          // Reassemble into one flat index + recompute group offsets
          const totalIndexCount = groupCounts.reduce((s, n) => s + n, 0)
          const flat = new Uint32Array(totalIndexCount)
          newGroups = []
          let cursor = 0
          for (let gi = 0; gi < geom.groups.length; gi++) {
            const src = groupResults[gi]
            flat.set(src, cursor)
            newGroups.push({
              start:         cursor,
              count:         src.length,
              materialIndex: geom.groups[gi].materialIndex ?? gi,
            })
            cursor += src.length
          }
          simplifiedIndex = flat
        } else {
          // ---------------------------------------------------------------
          // Single-material mesh (or non-indexed) — simplify as a whole
          // ---------------------------------------------------------------
          simplifiedIndex = simplifyIndexArray(
            indexArray,
            positionFlat,
            3,
            meshTarget * 3,
            geom
          )
        }

        if (!simplifiedIndex || simplifiedIndex.length === 0) {
          context.meta.warnings.push(
            `decimateMeshes: simplify returned 0 triangles for "${comp.id}" — keeping original`
          )
          return comp
        }

        const newGeom = geom.clone()
        newGeom.setIndex(new THREE.BufferAttribute(simplifiedIndex, 1))

        // Restore corrected group descriptors for multi-group meshes
        if (newGroups) {
          newGeom.groups = newGroups
        }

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

/**
 * Extract a compact, tightly-packed Float32Array from a BufferAttribute.
 *
 * Three.js GLTFLoader creates InterleavedBufferAttribute when a GLB packs
 * multiple vertex streams (position, normal, uv) into one buffer view.
 * In that case `attr.array` returns the *full* interleaved buffer, and
 * `attr.itemSize` is just the component count for this stream — not the
 * actual stride.  Passing that raw array to meshoptimizer with stride=itemSize
 * would violate the assertion `positions.length % stride == 0`.
 *
 * Fast-path: non-interleaved Float32Array with matching itemSize — returns
 * the existing typed array directly (no copy).
 */
export function toCompactFloat32(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  itemSize: number
): Float32Array {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isInterleaved = (attr as any).isInterleavedBufferAttribute === true
  if (!isInterleaved && attr.array instanceof Float32Array && attr.itemSize === itemSize) {
    return attr.array as Float32Array // fast path — already compact
  }
  const count = attr.count
  const out = new Float32Array(count * itemSize)
  for (let i = 0; i < count; i++) {
    out[i * itemSize]     = attr.getX(i)
    if (itemSize >= 2) out[i * itemSize + 1] = attr.getY(i)
    if (itemSize >= 3) out[i * itemSize + 2] = attr.getZ(i)
    if (itemSize >= 4) out[i * itemSize + 3] = attr.getW(i)
  }
  return out
}

/**
 * Simplify a triangle index array using meshoptimizer.
 *
 * Prefers `simplifyWithAttributes` (locks UV seams so they are not collapsed)
 * when available and UV data is present.  Falls back to `simplify` without
 * attribute locking otherwise.
 *
 * @param indexArray  - indices (flat, length = triCount * 3)
 * @param positions   - vertex positions flat array (x,y,z per vertex)
 * @param posStride   - component count per position (normally 3)
 * @param targetCount - desired output index count (triTarget * 3)
 * @param geom        - source geometry (used to read optional UV attributes)
 */
function simplifyIndexArray(
  indexArray: Uint32Array,
  positions: Float32Array,
  posStride: number,
  targetCount: number,
  geom: THREE.BufferGeometry
): Uint32Array {
  const S = _meshoptSimplifier

  // meshoptimizer asserts target_index_count <= indices.length.
  // When a mesh already has fewer triangles than its allocated budget the
  // target would exceed the current index count — skip simplification.
  if (targetCount >= indexArray.length) return indexArray

  // Attempt attribute-aware simplification to preserve UV seams.
  // simplifyWithAttributes signature:
  //   simplifyWithAttributes(indices, positions, posStride, attributes, attrStride, attrWeights, targetCount, error)
  // NOTE: attribute_weights must be a plain Array (meshoptimizer asserts Array.isArray).
  const uvAttr = geom.attributes.uv
  if (uvAttr && typeof S.simplifyWithAttributes === 'function') {
    try {
      // Use toCompactFloat32 so interleaved UV attributes are handled correctly.
      const uvArray = toCompactFloat32(uvAttr, 2)
      // Weight the UV attribute relative to position: 0.5 means UV seams are
      // weighted at half the importance of geometric distance, which prevents
      // UV-seam collapse without completely blocking decimation.
      const attrWeights = [0.5, 0.5]
      const [result] = S.simplifyWithAttributes(
        indexArray,
        positions,
        posStride,
        uvArray,
        2,            // UV stride (u, v)
        attrWeights,
        targetCount,
        0.01          // position error threshold
      )
      if (result && result.length > 0) return new Uint32Array(result)
    } catch {
      // simplifyWithAttributes failed (e.g. version mismatch) — fall through
    }
  }

  // Fallback: plain positional simplification
  const [result] = S.simplify(
    indexArray,
    positions,
    posStride,
    targetCount,
    0.01
  )
  return result && result.length > 0 ? new Uint32Array(result) : indexArray
}
