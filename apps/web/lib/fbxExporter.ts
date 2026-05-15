'use client'

/**
 * FBX Binary Exporter — FBX 7.4 format
 *
 * Produces a Unity-compatible binary FBX from the post-formatter ExportComponent[].
 *
 * Scope (v1):
 *   - SkinnedMesh components with rigid skin weights (from rigidSkinParentedMeshes formatter)
 *   - Bind pose only — no animations
 *   - Per-mesh Phong material with diffuse colour (PBR properties preserved as best-effort)
 *   - Coordinate system: Y-up, Z-forward, X-right (matches Three.js / FBX GlobalSettings default)
 *   - Units: centimetres (UnitScaleFactor = 1 — 1 FBX unit = 1 cm; all positions written ×100 from Three.js metres)
 *
 * Static Mesh components are skipped with a console warning.
 *
 * FBX binary format references:
 *   - Three.js FBXLoader (inverse direction)
 *   - Blender io_export_fbx.py
 *   - Autodesk FBX SDK documentation (sections 3–6)
 */

import * as THREE from 'three'
import type { ExportComponent } from './exportFormatter'
import {
  captureBoneSnapshotFromMatrices,
  type BoneSnapshot as DebugBoneSnapshot,
} from './skeletonDebug'
import { toCompactFloat32 } from './formatters/meshDecimator'

// ---------------------------------------------------------------------------
// Texture extraction — pulls PNG bytes from CanvasTexture / Texture.image
// ---------------------------------------------------------------------------

/**
 * Map of FBX property name → raw PNG bytes for a single material.
 *
 * Only the three Phong properties that Unity's FBXMaterialDescriptionPreprocessor
 * reliably maps to Standard shader slots are included:
 *
 *   DiffuseColor  → _Color / _MainTex (albedo)
 *   Bump          → _BumpMap (tangent-space normal map)
 *   EmissiveColor → _EmissionColor / _EmissionMap
 *
 * ORM (roughness/metalness/AO) is intentionally excluded — Phong materials have
 * no ORM slot.  Unity won't import an ORM texture connected to ShininessExponent
 * because that property is typed as a scalar Number, not a texture map. Users who
 * need ORM textures must assign them manually in Unity after import.
 */
export interface MaterialTextures {
  DiffuseColor?: Uint8Array    // albedo / base color map
  Bump?: Uint8Array              // tangent-space normal map
  EmissiveColor?: Uint8Array    // emissive map
}

/**
 * Extract embedded PNG bytes from a Three.js material's texture maps.
 * Works with CanvasTexture (from atlas) and any Texture whose .image is a
 * Canvas, Image, or ImageBitmap.
 *
 * Returns null for materials with no supported texture maps (solid-colour only).
 */
export function extractMaterialTextures(
  mat: THREE.Material
): MaterialTextures | null {
  const std = mat as THREE.MeshStandardMaterial
  const textures: MaterialTextures = {}
  let hasAny = false

  const extract = (tex: THREE.Texture | null | undefined): Uint8Array | undefined => {
    if (!tex?.image) return undefined
    const img = tex.image

    // HTMLCanvasElement — direct toDataURL
    if (typeof HTMLCanvasElement !== 'undefined' && img instanceof HTMLCanvasElement) {
      return dataUrlToBytes(img.toDataURL('image/png'))
    }

    // OffscreenCanvas
    if (typeof OffscreenCanvas !== 'undefined' && img instanceof OffscreenCanvas) {
      // OffscreenCanvas.toDataURL doesn't exist; draw to a regular canvas
      const c = document.createElement('canvas')
      c.width = img.width; c.height = img.height
      c.getContext('2d')!.drawImage(img, 0, 0)
      return dataUrlToBytes(c.toDataURL('image/png'))
    }

    // HTMLImageElement — draw to temp canvas
    if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
      const c = document.createElement('canvas')
      c.width = img.naturalWidth || img.width
      c.height = img.naturalHeight || img.height
      c.getContext('2d')!.drawImage(img, 0, 0)
      return dataUrlToBytes(c.toDataURL('image/png'))
    }

    // ImageBitmap
    if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
      const c = document.createElement('canvas')
      c.width = img.width; c.height = img.height
      c.getContext('2d')!.drawImage(img, 0, 0)
      return dataUrlToBytes(c.toDataURL('image/png'))
    }

    return undefined
  }

  const albedo = extract(std.map)
  if (albedo) { textures.DiffuseColor = albedo; hasAny = true }

  // ORM (roughness/metalness/AO) is intentionally NOT extracted — Phong materials
  // have no ORM slot and Unity will not map any Phong property to a PBR ORM texture.

  const normal = extract(std.normalMap)
  if (normal) { textures.Bump = normal; hasAny = true }

  const emissive = extract(std.emissiveMap)
  if (emissive) { textures.EmissiveColor = emissive; hasAny = true }

  return hasAny ? textures : null
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1]
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

// ---------------------------------------------------------------------------
// Binary writer
// ---------------------------------------------------------------------------

class BinaryWriter {
  private buf: Uint8Array
  private view: DataView
  private pos = 0

  constructor(initialSize = 8 * 1024 * 1024) {  // 8 MB initial capacity
    this.buf = new Uint8Array(initialSize)
    this.view = new DataView(this.buf.buffer)
  }

  private ensure(n: number): void {
    if (this.pos + n <= this.buf.length) return
    let size = this.buf.length
    while (size < this.pos + n) size *= 2
    const next = new Uint8Array(size)
    next.set(this.buf)
    this.buf = next
    this.view = new DataView(this.buf.buffer)
  }

  u8(v: number): void  { this.ensure(1); this.view.setUint8(this.pos++, v) }

  u32(v: number): void { this.ensure(4); this.view.setUint32(this.pos, v >>> 0, true); this.pos += 4 }

  i32(v: number): void { this.ensure(4); this.view.setInt32(this.pos, v, true); this.pos += 4 }

  /**
   * Write int64 as two consecutive uint32s (little-endian, lo word first).
   * Safe for positive integers up to 2^53 (JS Number limit).
   */
  i64(v: number): void {
    const lo = v >>> 0
    const hi = Math.floor(v / 0x100000000) >>> 0
    this.u32(lo)
    this.u32(hi)
  }

  f32(v: number): void { this.ensure(4); this.view.setFloat32(this.pos, v, true); this.pos += 4 }

  f64(v: number): void { this.ensure(8); this.view.setFloat64(this.pos, v, true); this.pos += 8 }

  bytes(data: Uint8Array | number[]): void {
    const u = data instanceof Uint8Array ? data : Uint8Array.from(data)
    this.ensure(u.length)
    this.buf.set(u, this.pos)
    this.pos += u.length
  }

  /** Write raw ASCII string bytes (no length prefix, no null terminator). */
  raw(s: string): void {
    for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i))
  }

  zeros(n: number): void {
    this.ensure(n)
    this.buf.fill(0, this.pos, this.pos + n)
    this.pos += n
  }

  /** Overwrite a previously-written uint32 at an absolute file offset. */
  patchU32(fileOffset: number, value: number): void {
    this.view.setUint32(fileOffset, value >>> 0, true)
  }

  get offset(): number { return this.pos }

  result(): Uint8Array { return this.buf.slice(0, this.pos) }
}

// ---------------------------------------------------------------------------
// FBX property encoders
//
// Each encoder is a closure (PropWriter) so it can be stored in an array and
// written to the buffer in a single pass after the propListLen is committed.
// ---------------------------------------------------------------------------

type PropWriter = (w: BinaryWriter) => void

const pI = (v: number): PropWriter => (w) => { w.u8(0x49 /* 'I' */); w.i32(v) }
const pL = (v: number): PropWriter => (w) => { w.u8(0x4C /* 'L' */); w.i64(v) }
const pD = (v: number): PropWriter => (w) => { w.u8(0x44 /* 'D' */); w.f64(v) }
const pC = (v: boolean): PropWriter => (w) => { w.u8(0x43 /* 'C' */); w.u8(v ? 1 : 0) }

/** String property ('S'). Handles embedded null bytes (used in FBX object names). */
const pS = (s: string): PropWriter => (w) => {
  // Encode to bytes first so we get the exact byte length for the length prefix.
  const bytes: number[] = []
  for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i) & 0xff)
  w.u8(0x53 /* 'S' */)
  w.u32(bytes.length)
  w.bytes(bytes)
}

/** Raw bytes property ('R'). */
const pR = (data: Uint8Array): PropWriter => (w) => {
  w.u8(0x52 /* 'R' */)
  w.u32(data.length)
  w.bytes(data)
}

/** float64[] array property ('d') — encoding 0 (uncompressed). */
const pAD = (arr: number[]): PropWriter => (w) => {
  w.u8(0x64 /* 'd' */)
  w.u32(arr.length)
  w.u32(0)                // encoding: 0 = uncompressed
  w.u32(arr.length * 8)   // compressedLength = raw byte length when uncompressed
  for (const v of arr) w.f64(v)
}

/** int32[] array property ('i') — encoding 0. */
const pAI = (arr: number[]): PropWriter => (w) => {
  w.u8(0x69 /* 'i' */)
  w.u32(arr.length)
  w.u32(0)
  w.u32(arr.length * 4)
  for (const v of arr) w.i32(v)
}

// ---------------------------------------------------------------------------
// FBX node writer
//
// FBX 7.4 binary node record layout:
//   endOffset(u32)  numProperties(u32)  propertyListLen(u32)
//   nameLen(u8)  name(bytes)
//   properties...
//   [children...]
//   [nullRecord: 13 zero bytes — only when children were written]
//
// endOffset = absolute file position of the first byte AFTER this node's
// last byte (inclusive of children and the null record).
// ---------------------------------------------------------------------------

function nd(
  w: BinaryWriter,
  name: string,
  props: PropWriter[],
  children?: (w: BinaryWriter) => void
): void {
  const endOffsetPos = w.offset     // will be backpatched
  w.u32(0)                           // endOffset placeholder
  w.u32(props.length)                // numProperties

  const propListLenPos = w.offset
  w.u32(0)                           // propertyListLen placeholder

  w.u8(name.length)
  w.raw(name)

  const propsStart = w.offset
  for (const p of props) p(w)
  w.patchU32(propListLenPos, w.offset - propsStart)

  if (children) {
    children(w)
    w.zeros(13)  // null record terminates the children list
  }

  w.patchU32(endOffsetPos, w.offset)
}

// ---------------------------------------------------------------------------
// Properties70 helper
//
// A Properties70 block contains zero or more "P" sub-nodes:
//   P: "Name", "Type", "SubType", "Flags", value1, value2, ...
// ---------------------------------------------------------------------------

function p70(
  w: BinaryWriter,
  name: string,
  type: string,
  subtype: string,
  flags: string,
  ...vals: PropWriter[]
): void {
  nd(w, 'P', [pS(name), pS(type), pS(subtype), pS(flags), ...vals])
}

// ---------------------------------------------------------------------------
// ID generator (module-level, reset at start of each export)
// ---------------------------------------------------------------------------

let _idCounter = 100_000_000

const makeId = (): number => _idCounter++

function resetIds(): void { _idCounter = 100_000_000 }

// ---------------------------------------------------------------------------
// Coordinate helpers
// ---------------------------------------------------------------------------

/**
 * Convert a THREE.Matrix4 (column-major storage) to FBX row-major float64[16].
 *
 * THREE elements[]: [c0r0, c0r1, c0r2, c0r3, c1r0, c1r1, ...]
 * FBX row-major:    [r0c0, r0c1, r0c2, r0c3, r1c0, r1c1, ...]
 * → transpose the column-major layout.
 */
/**
 * Convert a THREE.Matrix4 to a flat float64[16] array in FBX row-major format.
 *
 * THREE.js stores matrices column-major: elements = [col0, col1, col2, col3].
 * FBX uses row-vector convention, so its 4×4 matrices are stored row-major
 * with translation in the LAST ROW (positions [12,13,14]).
 *
 * Writing Three.js elements in storage order maps each column to an FBX row:
 *   FBX row 0 = Three.js col 0 = local X axis
 *   FBX row 1 = Three.js col 1 = local Y axis
 *   FBX row 2 = Three.js col 2 = local Z axis
 *   FBX row 3 = Three.js col 3 = [tx, ty, tz, 1]
 *
 * The previous (incorrect) transpose put translation at positions [3,7,11]
 * instead of [12,13,14], so Blender read translation = (0,0,0) from row 3.
 *
 * @param tScale  Optional scale applied to translation components only (e[12–14]).
 *                Pass 100 to convert metre-unit source matrices to centimetres,
 *                matching UnitScaleFactor=1 FBX files.
 */
function mat4FBX(m: THREE.Matrix4, tScale = 1): number[] {
  const e = m.elements
  return [
    e[0],  e[1],  e[2],  e[3],
    e[4],  e[5],  e[6],  e[7],
    e[8],  e[9],  e[10], e[11],
    e[12] * tScale, e[13] * tScale, e[14] * tScale, e[15],
  ]
}

const MAT4_IDENTITY_FBX = mat4FBX(new THREE.Matrix4())

/** Convert a quaternion to XYZ Euler angles in degrees. */
/** Convert a quaternion to XYZ Euler angles in degrees for FBX Lcl Rotation.
 *
 * FBX default rotation order is eEulerXYZ (= 0). In column-vector convention
 * this means "apply X rotation first, then Y, then Z", which in matrix form is:
 *   M = Rz(z) * Ry(y) * Rx(x)  (rightmost applied first in column-vector)
 *
 * This is exactly Three.js Euler order 'ZYX' (M = Rz*Ry*Rx). Using 'XYZ'
 * gives M = Rx*Ry*Rz, which differs for any bone with multi-axis rotation
 * (e.g. shoulders), causing those bones to appear twisted in Pose Mode.
 */
function eulerDegXYZ(q: THREE.Quaternion): [number, number, number] {
  const e = new THREE.Euler().setFromQuaternion(q, 'ZYX')
  const r2d = 180 / Math.PI
  return [e.x * r2d, e.y * r2d, e.z * r2d]
}

// ---------------------------------------------------------------------------
// Geometry extraction
// ---------------------------------------------------------------------------

interface GeoData {
  vertexCount: number
  vertices: number[]   // xyz per control point (flat)
  polyIdx: number[]    // PolygonVertexIndex — last vertex of each tri is bitwise-NOT encoded
  faceVerts: number[]  // raw face-vertex indices (before FBX NOT encoding) — used for UV/Normal index arrays
  normals: number[]    // xyz per control point (flat)
  uvs: number[]        // xy per control point (flat)
  /** boneIndex → { indices: vertex indices, weights: skin weights } */
  clusters: Map<number, { indices: number[]; weights: number[] }>
}

function extractGeo(mesh: THREE.SkinnedMesh, boneInverseMatrices?: THREE.Matrix4[]): GeoData {
  // GLTFLoader can produce InterleavedBufferAttribute when a GLB packs multiple
  // vertex streams into one buffer view.  BufferGeometry.clone() preserves the
  // interleaved structure (it passes a shared `data` map to attribute.clone(data)),
  // so cloning alone does not fix the issue.  For an InterleavedBufferAttribute,
  // `.array` returns the full stride buffer and
  //   count = fullBufferLength / itemSize  →  fractional  →  "Invalid array length"
  // when used in `new Array(n * 3)` or `normals.length = n * 3`.
  //
  // Fix: use toCompactFloat32() which reads each component via getX/getY/getZ,
  // correctly handling both regular BufferAttribute and InterleavedBufferAttribute.
  // Vertex count is taken from attribute.count which is correct for both types.
  const geo = mesh.geometry
  const rawPos  = geo.attributes.position  as THREE.BufferAttribute | THREE.InterleavedBufferAttribute
  const rawNorm = geo.attributes.normal    as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined
  const rawUV   = geo.attributes.uv        as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined
  const rawSI   = geo.attributes.skinIndex  as THREE.BufferAttribute | undefined
  const rawSW   = geo.attributes.skinWeight as THREE.BufferAttribute | undefined

  // n is the true vertex count — correct for both interleaved and plain attrs.
  const n = rawPos.count

  // Compact float arrays — safe to index as [i*itemSize + component].
  const posFlat  = toCompactFloat32(rawPos, 3)
  const normFlat = rawNorm ? toCompactFloat32(rawNorm, 3) : null
  const uvFlat   = rawUV   ? toCompactFloat32(rawUV, 2)   : null

  // Wrap compact arrays in plain BufferAttributes so the rest of extractGeo
  // can use the same getX/getY/getZ API uniformly.
  const posAttr  = new THREE.BufferAttribute(posFlat, 3)
  const normAttr = normFlat ? new THREE.BufferAttribute(normFlat, 3) : undefined
  const uvAttr   = uvFlat   ? new THREE.BufferAttribute(uvFlat, 2)   : undefined
  // skinIndex/skinWeight are always rigid non-interleaved attrs set by our pipeline.
  const siAttr   = rawSI
  const swAttr   = rawSW

  // Control point positions — written in centimetres (source metres × 100).
  // UnitScaleFactor=1 means 1 FBX unit = 1 cm; multiplying here keeps vertex
  // positions in the same unit as the bone Lcl Translations and matrices.
  //
  // When boneInverseMatrices is provided we transform each vertex from world
  // space into its primary bone's local space before writing.  This makes
  // vertex positions bone-local so that Unity's skinning formula
  //   vertex_final = bone_current × TransformLink^-1 × vertex
  // produces the correct result even when Unity treats TransformLink as identity
  // (which is the observed Unity behaviour for our FBX structure).  With
  // bone-local vertices and TransformLink = identity the formula reduces to
  //   vertex_final = bone_current × vertex_bone_local = correct world position.
  const CM = 100
  const _tmpPos  = new THREE.Vector3()
  const _tmpNorm = new THREE.Vector3()
  const vertices = new Array<number>(n * 3)
  for (let i = 0; i < n; i++) {
    if (boneInverseMatrices && siAttr) {
      const bi   = siAttr.getComponent(i, 0)
      const invM = boneInverseMatrices[bi]
      if (invM) {
        _tmpPos.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(invM)
        vertices[i * 3]     = _tmpPos.x * CM
        vertices[i * 3 + 1] = _tmpPos.y * CM
        vertices[i * 3 + 2] = _tmpPos.z * CM
        continue
      }
    }
    vertices[i * 3]     = posAttr.getX(i) * CM
    vertices[i * 3 + 1] = posAttr.getY(i) * CM
    vertices[i * 3 + 2] = posAttr.getZ(i) * CM
  }

  // Triangle indices → PolygonVertexIndex
  // FBX encodes the last vertex of each polygon with bitwise NOT: ~v = -(v+1)
  const idxSrc: ArrayLike<number> = geo.index
    ? geo.index.array
    : Array.from({ length: n }, (_, i) => i)
  const triCount = Math.floor(idxSrc.length / 3)
  const polyIdx = new Array<number>(triCount * 3)
  const faceVerts = new Array<number>(triCount * 3)
  for (let t = 0; t < triCount; t++) {
    const a = idxSrc[t * 3], b = idxSrc[t * 3 + 1], c = idxSrc[t * 3 + 2]
    polyIdx[t * 3]     = a
    polyIdx[t * 3 + 1] = b
    polyIdx[t * 3 + 2] = ~c   // bitwise NOT  ≡  -(v+1)
    faceVerts[t * 3]     = a
    faceVerts[t * 3 + 1] = b
    faceVerts[t * 3 + 2] = c
  }

  // Normals per control point.
  // When vertices are written in bone-local space, normals must also be
  // transformed into that bone-local space (direction only — no translation).
  const normals: number[] = []
  if (normAttr) {
    normals.length = n * 3
    for (let i = 0; i < n; i++) {
      if (boneInverseMatrices && siAttr) {
        const bi   = siAttr.getComponent(i, 0)
        const invM = boneInverseMatrices[bi]
        if (invM) {
          _tmpNorm.set(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i))
                  .transformDirection(invM)
          normals[i * 3]     = _tmpNorm.x
          normals[i * 3 + 1] = _tmpNorm.y
          normals[i * 3 + 2] = _tmpNorm.z
          continue
        }
      }
      normals[i * 3]     = normAttr.getX(i)
      normals[i * 3 + 1] = normAttr.getY(i)
      normals[i * 3 + 2] = normAttr.getZ(i)
    }
  }

  // UVs per control point — flip V for FBX convention.
  // The atlas uses flipY=false (canvas convention: V=0 at top of image).
  // FBX UV convention: V=0 at bottom of image. So we write (u, 1-v).
  const uvs: number[] = []
  if (uvAttr) {
    uvs.length = n * 2
    for (let i = 0; i < n; i++) {
      uvs[i * 2]     = uvAttr.getX(i)
      uvs[i * 2 + 1] = 1.0 - uvAttr.getY(i)
    }
  }

  // Skin clusters: boneIndex → { vertex indices, weights }
  const clusters = new Map<number, { indices: number[]; weights: number[] }>()
  if (siAttr && swAttr) {
    for (let v = 0; v < n; v++) {
      for (let slot = 0; slot < 4; slot++) {
        const wt = swAttr.getComponent(v, slot)
        if (wt <= 0) continue
        const bi = siAttr.getComponent(v, slot)
        if (!clusters.has(bi)) clusters.set(bi, { indices: [], weights: [] })
        const c = clusters.get(bi)!
        c.indices.push(v)
        c.weights.push(wt)
      }
    }
  }

  return { vertexCount: n, vertices, polyIdx, faceVerts, normals, uvs, clusters }
}

// ---------------------------------------------------------------------------
// FBX name helper
//
// Binary FBX uses "\x00\x01" as a separator between the instance name and
// the class name in object node second-string properties. This improves
// compatibility with Autodesk FBX SDK (used by Unity's importer).
// ---------------------------------------------------------------------------

const fbxName = (instance: string, cls: string): string =>
  `${instance}\x00\x01${cls}`

// ---------------------------------------------------------------------------
// Main export function
// ---------------------------------------------------------------------------

/**
 * Serialize a post-formatter ExportComponent[] to a binary FBX 7.4 Blob.
 *
 * The skeleton component's SkinnedMesh carries the shared skeleton (bones +
 * boneInverses) that all bit SkinnedMeshes are bound to.
 *
 * @param perMeshTextures  Optional per-mesh-index texture maps extracted by
 *                         extractMaterialTextures(). When provided, the FBX
 *                         embeds Texture + Video objects connected to each
 *                         material so Unity imports the atlas images.
 */
interface FBXExportResult {
  blob: Blob
  debugCapture?: {
    /**
     * boneWorldMatrices — bone world matrices WITH any residual armature scale.
     * Used internally to derive boneInverseMatrices (via the NoScale version).
     * NOTE: TransformLink and BindPose PoseNode matrices are written as identity
     * (bone-local vertex storage — see fbx-exporter-conventions.md §4).
     * This data is NOT what is physically in the FBX TransformLink/BindPose nodes.
     */
    postExportPose: DebugBoneSnapshot[]
    /**
     * boneWorldMatricesNoScale — bone world matrices with scale stripped to (1,1,1).
     * This is the canonical rest-pose joint data for the FBX export:
     *   1. Lcl Translation source: positions × 100 cm → defines the skeleton shape in FBX.
     *   2. boneInverseMatrices = inv(this) → transforms vertices to bone-local space.
     * The BindPose PoseNode matrices are identity (not these), but importers reconstruct
     * the correct rest pose from the Lcl Translation hierarchy.
     */
    postExportReference: DebugBoneSnapshot[]
  }
}

export function exportAvatarFBX(
  formatted: ExportComponent[],
  avatarName: string,
  perMeshTextures?: (MaterialTextures | null)[],
  debugSkeletonCapture?: boolean,
  allowSkeletonOnly?: boolean
): FBXExportResult {
  resetIds()

  // -------------------------------------------------------------------------
  // Extract skeleton and mesh components
  // -------------------------------------------------------------------------

  const skeletonComp = formatted.find((c) => c.id === 'skeleton')
  if (!skeletonComp || !(skeletonComp.mesh as THREE.SkinnedMesh).isSkinnedMesh) {
    throw new Error('[fbxExporter] No skeleton SkinnedMesh component found.')
  }
  const carrier  = skeletonComp.mesh as THREE.SkinnedMesh
  const skeleton = carrier.skeleton

  const meshComps = formatted.filter((c) => {
    if (c.id === 'skeleton') return false
    if ((c.mesh as THREE.SkinnedMesh).isSkinnedMesh) return true
    console.warn(
      `[fbxExporter] Skipping static Mesh "${c.originalName}" — ` +
      'only SkinnedMesh supported in FBX v1 export. ' +
      'This bit was not converted by rigidSkinParentedMeshes (bone name mismatch or missing component).'
    )
    return false
  })

  // Guard: refuse to produce a skeleton-only FBX unless explicitly allowed.
  // (Unity/Blender would import an empty armature with no geometry, which is
  // not useful as an avatar — but intentional for skeleton guide downloads.)
  if (meshComps.length === 0 && !allowSkeletonOnly) {
    throw new Error(
      '[fbxExporter] No bit meshes survived the formatter pipeline — the FBX would contain ' +
      'only the skeleton with no geometry. ' +
      'Check that bits are placed on the avatar and that rigidSkinParentedMeshes converted them ' +
      '(watch for "Bone not found" warnings above).'
    )
  }

  // -------------------------------------------------------------------------
  // Pre-extract geometry and assign all FBX IDs
  // -------------------------------------------------------------------------

  const armatureId    = makeId()
  const boneIds       = skeleton.bones.map(() => makeId())
  const nodeAttrIds   = skeleton.bones.map(() => makeId())  // LimbNode NodeAttribute per bone
  const poseId        = makeId()                            // BindPose

  const geoIds        = meshComps.map(() => makeId())
  const meshModelIds  = meshComps.map(() => makeId())
  const matIds        = meshComps.map(() => makeId())
  const skinIds       = meshComps.map(() => makeId())

  // cluster IDs: per-mesh map from boneIndex → clusterId
  const clusterIdMaps = meshComps.map(() => new Map<number, number>())

  // -------------------------------------------------------------------------
  // Build per-bone world matrices (must be computed before geometry extraction
  // so we can bake vertices into bone-local space inside extractGeo).
  // -------------------------------------------------------------------------

  // boneToIdx: Object3D reference → index in skeleton.bones
  const boneToIdx = new Map<THREE.Object3D, number>()
  skeleton.bones.forEach((b, i) => boneToIdx.set(b, i))

  // Per-bone world matrices copied directly from each bone's matrixWorld.
  const boneWorldMatrices = skeleton.bones.map(b =>
    new THREE.Matrix4().copy(b.matrixWorld)
  )

  // Scale-free versions: strip any inherited armature scale (e.g. the 0.01 scale
  // that Blender/Mixamo GLBs apply to the armature object).  BindPose and
  // TransformLink must be pure T×R because FBX LimbNode Lcl Scaling = 1.
  const boneWorldMatricesNoScale = boneWorldMatrices.map(m => {
    const p = new THREE.Vector3()
    const q = new THREE.Quaternion()
    const s = new THREE.Vector3()
    m.decompose(p, q, s)
    return new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1))
  })

  // Inverse bone world matrices — used to bake vertices into bone-local space
  // so that the FBX skinning formula works even when Unity treats TransformLink
  // as identity (the observed Unity behaviour).  See extractGeo for details.
  const boneInverseMatrices = boneWorldMatricesNoScale.map(m =>
    new THREE.Matrix4().copy(m).invert()
  )

  const geodata = meshComps.map((comp, mi) => {
    const gd = extractGeo(comp.mesh as THREE.SkinnedMesh, boneInverseMatrices)
    for (const bi of gd.clusters.keys()) {
      clusterIdMaps[mi].set(bi, makeId())
    }
    return gd
  })

  const totalClusters = clusterIdMaps.reduce((sum, m) => sum + m.size, 0)

  // -------------------------------------------------------------------------
  // Texture + Video ID allocation
  //
  // FBX embeds textures as a (Texture, Video) pair per map slot. Each
  // Texture is connected to its Material via an OP connection on the
  // property name (e.g. "DiffuseColor"), and each Video is connected to
  // its Texture via OO.
  // -------------------------------------------------------------------------

  /** Per-mesh array of { propName, texId, videoId, pngBytes, filename } */
  interface TexEntry {
    propName: string      // FBX property name on the material (e.g. "DiffuseColor")
    texId: number
    videoId: number
    pngBytes: Uint8Array
    filename: string
  }
  const meshTexEntries: TexEntry[][] = meshComps.map((_, mi) => {
    const texData = perMeshTextures?.[mi]
    if (!texData) return []
    const entries: TexEntry[] = []
    // Use deduplicated name (baseName_mi) so each mesh gets unique texture
    // filenames. originalName can collide (e.g. multiple "geometry_0" meshes).
    const baseName = meshComps[mi].originalName || `mesh_${mi}`
    const uniqueName = `${baseName}_${mi}`
    for (const [propName, bytes] of Object.entries(texData)) {
      if (!bytes) continue
      entries.push({
        propName,
        texId: makeId(),
        videoId: makeId(),
        pngBytes: bytes as Uint8Array,
        filename: `${uniqueName}_${propName}.png`,
      })
    }
    return entries
  })
  const totalTextures = meshTexEntries.reduce((sum, e) => sum + e.length, 0)

  // boneToIdx, boneWorldMatrices, boneWorldMatricesNoScale, boneInverseMatrices
  // were all computed in the pre-extraction block above.

  // Debug skeleton capture for the FBX export.
  //
  // postExportPose: boneWorldMatrices — bone world matrices WITH any residual armature scale.
  //   These are NOT written to TransformLink or BindPose (both are identity in the bone-local
  //   vertex storage paradigm). Used here only to capture the raw matrixWorld state for
  //   comparison with boneWorldMatricesNoScale (scale difference diagnostic).
  //
  // postExportReference: boneWorldMatricesNoScale — scale-stripped bone world matrices.
  //   These are the actual rest-pose joint data written to the FBX:
  //   1. Lcl Translation positions (× 100 cm) — encodes the skeleton hierarchy / rest pose.
  //   2. boneInverseMatrices = inv(this) — for vertex-to-bone-local baking (skinning fix).
  //   BindPose PoseNode matrices are identity; importers use the Lcl Translation chain instead.
  let fbxDebugCapture: FBXExportResult['debugCapture']
  if (debugSkeletonCapture) {
    const bonesAsObj = skeleton.bones as unknown as THREE.Object3D[]
    fbxDebugCapture = {
      postExportPose: captureBoneSnapshotFromMatrices(bonesAsObj, boneWorldMatrices),
      postExportReference: captureBoneSnapshotFromMatrices(bonesAsObj, boneWorldMatricesNoScale),
    }
  }

  // -------------------------------------------------------------------------
  // Write binary FBX
  // -------------------------------------------------------------------------

  const w = new BinaryWriter()

  // ---- FBX magic + version ----
  // "Kaydara FBX Binary  " (20 chars) + 0x00 + 0x1A + 0x00 + version(u32)
  w.raw('Kaydara FBX Binary  ')
  w.u8(0x00); w.u8(0x1A); w.u8(0x00)
  w.u32(7400)

  // ---- FBXHeaderExtension ----
  nd(w, 'FBXHeaderExtension', [], (w) => {
    nd(w, 'FBXHeaderVersion', [pI(1003)])
    nd(w, 'FBXVersion',       [pI(7400)])
    nd(w, 'EncryptionType',   [pI(0)])
    nd(w, 'CreationTimeStamp', [], (w) => {
      nd(w, 'Version',     [pI(1000)])
      nd(w, 'Year',        [pI(2026)])
      nd(w, 'Month',       [pI(1)])
      nd(w, 'Day',         [pI(1)])
      nd(w, 'Hour',        [pI(0)])
      nd(w, 'Minute',      [pI(0)])
      nd(w, 'Second',      [pI(0)])
      nd(w, 'Millisecond', [pI(0)])
    })
    nd(w, 'Creator', [pS('Atomic Rig FBX Exporter 1.0')])
    nd(w, 'SceneInfo', [
      pS(fbxName('GlobalInfo', 'SceneInfo')),
      pS('UserData'),
    ], (w) => {
      nd(w, 'Type',    [pS('UserData')])
      nd(w, 'Version', [pI(100)])
      nd(w, 'MetaData', [], (w) => {
        nd(w, 'Version',  [pI(100)])
        nd(w, 'Title',    [pS('')])
        nd(w, 'Subject',  [pS('')])
        nd(w, 'Author',   [pS('')])
        nd(w, 'Keywords', [pS('')])
        nd(w, 'Revision', [pS('')])
        nd(w, 'Comment',  [pS('')])
      })
      nd(w, 'Properties70', [], (w) => {
        p70(w, 'DocumentUrl',    'KString', 'Url', 'F', pS(`${avatarName}.fbx`))
        p70(w, 'SrcDocumentUrl', 'KString', 'Url', 'F', pS(`${avatarName}.fbx`))
        p70(w, 'Original', 'Compound', '', 'F')
        p70(w, 'Original|ApplicationVendor',  'KString', '', 'F', pS('Atomic Rig'))
        p70(w, 'Original|ApplicationName',    'KString', '', 'F', pS('Atomic Rig'))
        p70(w, 'Original|ApplicationVersion', 'KString', '', 'F', pS('1.0'))
        p70(w, 'Original|DateTime_GMT',       'DateTime', '', 'F', pS(''))
        p70(w, 'Original|FileName',           'KString', '', 'F', pS(`${avatarName}.fbx`))
        p70(w, 'LastSaved', 'Compound', '', 'F')
        p70(w, 'LastSaved|ApplicationVendor',  'KString', '', 'F', pS('Atomic Rig'))
        p70(w, 'LastSaved|ApplicationName',    'KString', '', 'F', pS('Atomic Rig'))
        p70(w, 'LastSaved|ApplicationVersion', 'KString', '', 'F', pS('1.0'))
        p70(w, 'LastSaved|DateTime_GMT',       'DateTime', '', 'F', pS(''))
      })
    })
  })

  // ---- FileId ----
  // FBX has strict CRC rules tied to the file timestamp. The FileId,
  // CreationTime, and footer _FOOT_ID must all correspond to the same
  // timestamp. We use Blender's fixed-timestamp workaround: write the
  // known FileId bytes that match the fixed CreationTime below.
  nd(w, 'FileId', [pR(new Uint8Array([
    0x28, 0xB3, 0x2A, 0xEB, 0xB6, 0x24, 0xCC, 0xC2,
    0xBF, 0xC8, 0xB0, 0x2A, 0xA9, 0x2B, 0xFC, 0xF1,
  ]))])

  // ---- CreationTime + Creator ----
  // Must be '1970-01-01 10:00:00:000' (note: 10:00, not 00:00) to match the
  // FileId and _FOOT_ID CRC constants from Blender's workaround.
  nd(w, 'CreationTime', [pS('1970-01-01 10:00:00:000')])
  nd(w, 'Creator',      [pS('Atomic Rig FBX Exporter 1.0')])

  // ---- GlobalSettings ----
  nd(w, 'GlobalSettings', [], (w) => {
    nd(w, 'Version', [pI(1000)])
    nd(w, 'Properties70', [], (w) => {
      // Y-up, Z-forward, X-right (matches Three.js; no coordinate flip needed)
      p70(w, 'UpAxis',             'int', 'Integer', '', pI(1))   // Y
      p70(w, 'UpAxisSign',         'int', 'Integer', '', pI(1))
      p70(w, 'FrontAxis',          'int', 'Integer', '', pI(2))   // Z
      p70(w, 'FrontAxisSign',      'int', 'Integer', '', pI(1))
      p70(w, 'CoordAxis',          'int', 'Integer', '', pI(0))   // X
      p70(w, 'CoordAxisSign',      'int', 'Integer', '', pI(1))
      p70(w, 'OriginalUpAxis',     'int', 'Integer', '', pI(1))
      p70(w, 'OriginalUpAxisSign', 'int', 'Integer', '', pI(1))
      // UnitScaleFactor = 1 → 1 FBX unit = 1 centimetre.
      // All position data (bone Lcl Translations, vertex positions, BindPose/
      // TransformLink matrices) is written in centimetres (source metres × 100).
      //
      // This is the most reliable unit for Unity's FBX importer.  With
      // UnitScaleFactor=100 (metres) Unity occasionally applies its internal
      // unit conversion differently to bone transforms vs. mesh vertices, causing
      // the "exploding mesh" artifact.  UnitScaleFactor=1 (cm) triggers Unity's
      // standard cm→m path (÷100) which is applied uniformly to everything.
      //
      // Blender compensates: it reads UnitScaleFactor=1 and imports with an
      // armature scale of 0.01, so real-world proportions are identical to the
      // previous metre-unit approach — bones still appear at correct heights.
      p70(w, 'UnitScaleFactor',         'double', 'Number', '', pD(1.0))
      p70(w, 'OriginalUnitScaleFactor', 'double', 'Number', '', pD(1.0))
      p70(w, 'AmbientColor',    'ColorRGB', 'Color', '', pD(0), pD(0), pD(0))
      p70(w, 'DefaultCamera',   'KString', '', '',  pS('Producer Perspective'))
      p70(w, 'TimeMode',        'enum', '', '', pI(6))   // FbxTime::eFrames30
      p70(w, 'TimeProtocol',    'enum', '', '', pI(2))
      p70(w, 'SnapOnFrameMode', 'enum', '', '', pI(0))
      p70(w, 'TimeSpanStart',   'KTime', 'Time', '', pL(0))
      p70(w, 'TimeSpanStop',    'KTime', 'Time', '', pL(153_953_860_000))
      p70(w, 'CustomFrameRate', 'double', 'Number', '', pD(-1.0))
      p70(w, 'CurrentTimeMarker', 'int', 'Integer', '', pI(-1))
    })
  })

  // ---- Documents ----
  const documentId = makeId()
  nd(w, 'Documents', [], (w) => {
    nd(w, 'Count', [pI(1)])
    nd(w, 'Document', [pL(documentId), pS(''), pS('Scene')], (w) => {
      nd(w, 'RootNode', [pL(0)])
    })
  })

  // ---- References ----
  nd(w, 'References', [])

  // ---- Definitions ----
  const nBones  = skeleton.bones.length
  const nMeshes = meshComps.length

  // Definitions::Count = sum of all ObjectType counts (includes GlobalSettings).
  // Objects section count = same minus GlobalSettings (GS lives outside Objects).
  const totalDefinitions =
    1                           // GlobalSettings (not in Objects)
    + 1 + nBones + nMeshes      // Model: armature + bones + mesh models
    + nMeshes                   // Geometry
    + nMeshes                   // Material
    + nMeshes + totalClusters   // Deformer: skin + clusters
    + nBones                    // NodeAttribute (LimbNode, one per bone)
    + 1                         // Pose (BindPose)
    + totalTextures             // Texture
    + totalTextures             // Video (one per texture)

  nd(w, 'Definitions', [], (w) => {
    nd(w, 'Version', [pI(100)])
    nd(w, 'Count',   [pI(totalDefinitions)])

    const objType = (type: string, count: number, template?: (w: BinaryWriter) => void) =>
      nd(w, 'ObjectType', [pS(type)], (w) => {
        nd(w, 'Count', [pI(count)])
        if (template) template(w)
      })

    objType('GlobalSettings', 1)

    if (1 + nBones + nMeshes > 0) objType('Model', 1 + nBones + nMeshes)
    if (nMeshes > 0)              objType('Geometry', nMeshes)

    // Material PropertyTemplate — Unity needs "FbxSurfacePhong" to instantiate
    // the correct SDK class for reading Phong material properties.
    if (nMeshes > 0) objType('Material', nMeshes, (w) => {
      nd(w, 'PropertyTemplate', [pS('FbxSurfacePhong')], (w) => {
        nd(w, 'Properties70', [], (w) => {
          p70(w, 'ShadingModel',        'KString', '',       '',  pS('Phong'))
          p70(w, 'MultiLayer',          'bool',    '',       '',  pI(0))
          p70(w, 'EmissiveColor',       'Color',   '',       'A', pD(0), pD(0), pD(0))
          p70(w, 'EmissiveFactor',      'Number',  '',       'A', pD(1))
          p70(w, 'AmbientColor',        'Color',   '',       'A', pD(0.2), pD(0.2), pD(0.2))
          p70(w, 'AmbientFactor',       'Number',  '',       'A', pD(1))
          p70(w, 'DiffuseColor',        'Color',   '',       'A', pD(0.8), pD(0.8), pD(0.8))
          p70(w, 'DiffuseFactor',       'Number',  '',       'A', pD(1))
          p70(w, 'TransparentColor',    'Color',   '',       'A', pD(0), pD(0), pD(0))
          p70(w, 'TransparencyFactor',  'Number',  '',       'A', pD(0))
          p70(w, 'Opacity',             'Number',  '',       'A', pD(1))
          p70(w, 'NormalMap',           'Vector3D','Vector', '',  pD(0), pD(0), pD(0))
          p70(w, 'Bump',               'Vector3D','Vector', '',  pD(0), pD(0), pD(0))
          p70(w, 'BumpFactor',          'double',  'Number', '',  pD(1))
          p70(w, 'DisplacementColor',   'ColorRGB','Color',  '',  pD(0), pD(0), pD(0))
          p70(w, 'DisplacementFactor',  'double',  'Number', '',  pD(1))
          p70(w, 'SpecularColor',       'Color',   '',       'A', pD(0.2), pD(0.2), pD(0.2))
          p70(w, 'SpecularFactor',      'Number',  '',       'A', pD(1))
          p70(w, 'Shininess',           'Number',  '',       'A', pD(20))
          p70(w, 'ShininessExponent',   'Number',  '',       'A', pD(20))
          p70(w, 'ReflectionColor',     'Color',   '',       'A', pD(0), pD(0), pD(0))
          p70(w, 'ReflectionFactor',    'Number',  '',       'A', pD(1))
        })
      })
    })

    if (nMeshes + totalClusters > 0) objType('Deformer', nMeshes + totalClusters)
    if (nBones > 0)                  objType('NodeAttribute', nBones)
    objType('Pose', 1)

    // Texture PropertyTemplate — Unity needs "FbxFileTexture" to instantiate
    // the correct SDK class that exposes embedded texture data.
    if (totalTextures > 0) objType('Texture', totalTextures, (w) => {
      nd(w, 'PropertyTemplate', [pS('FbxFileTexture')], (w) => {
        nd(w, 'Properties70', [], (w) => {
          p70(w, 'TextureTypeUse',          'enum',     '',       '', pI(0))
          p70(w, 'AlphaSource',             'enum',     '',       '', pI(2))
          p70(w, 'Texture alpha',           'double',   'Number', '', pD(1))
          p70(w, 'PremultiplyAlpha',        'bool',     '',       '', pI(1))
          p70(w, 'CurrentTextureBlendMode', 'enum',     '',       '', pI(1))
          p70(w, 'CurrentMappingType',      'enum',     '',       '', pI(0))
          p70(w, 'UVSet',                   'KString',  '',       '', pS('default'))
          p70(w, 'WrapModeU',              'enum',     '',       '', pI(0))
          p70(w, 'WrapModeV',              'enum',     '',       '', pI(0))
          p70(w, 'UVSwap',                 'bool',     '',       '', pI(0))
          p70(w, 'Translation',            'Vector3D', 'Vector', '', pD(0), pD(0), pD(0))
          p70(w, 'Rotation',              'Vector3D', 'Vector', '', pD(0), pD(0), pD(0))
          p70(w, 'Scaling',               'Vector3D', 'Vector', '', pD(1), pD(1), pD(1))
          p70(w, 'TextureRotationPivot',  'Vector3D', 'Vector', '', pD(0), pD(0), pD(0))
          p70(w, 'TextureScalingPivot',   'Vector3D', 'Vector', '', pD(0), pD(0), pD(0))
          p70(w, 'UseMaterial',            'bool',     '',       '', pI(0))
          p70(w, 'UseMipMap',              'bool',     '',       '', pI(0))
        })
      })
    })

    // Video PropertyTemplate — Unity needs "FbxVideo" to instantiate the
    // SDK class that exposes FbxVideo::GetContent() for embedded image data.
    if (totalTextures > 0) objType('Video', totalTextures, (w) => {
      nd(w, 'PropertyTemplate', [pS('FbxVideo')], (w) => {
        nd(w, 'Properties70', [], (w) => {
          p70(w, 'Width',                'int',    'Integer', '', pI(0))
          p70(w, 'Height',               'int',    'Integer', '', pI(0))
          p70(w, 'Path',                 'KString','Url',     '', pS(''))
          p70(w, 'AccessMode',           'enum',   '',        '', pI(0))
          p70(w, 'StartFrame',           'int',    'Integer', '', pI(0))
          p70(w, 'StopFrame',            'int',    'Integer', '', pI(0))
          p70(w, 'Offset',              'KTime',  'Time',    '', pL(0))
          p70(w, 'PlaySpeed',           'double',  'Number', '', pD(0))
          p70(w, 'FreeRunning',         'bool',    '',       '', pI(0))
          p70(w, 'Loop',                'bool',    '',       '', pI(0))
          p70(w, 'InterlaceMode',       'enum',    '',       '', pI(0))
          p70(w, 'ImageSequence',       'bool',    '',       '', pI(0))
          p70(w, 'ImageSequenceOffset', 'int',    'Integer', '', pI(0))
          p70(w, 'FrameRate',           'double',  'Number', '', pD(0))
          p70(w, 'LastFrame',           'int',    'Integer', '', pI(0))
        })
      })
    })
  })

  // ---- Objects ----
  nd(w, 'Objects', [], (w) => {

    // ---- Armature (Null) ----
    nd(w, 'Model', [pL(armatureId), pS(fbxName('Armature', 'Model')), pS('Null')], (w) => {
      nd(w, 'Version', [pI(232)])
      nd(w, 'Properties70', [], (w) => {
        p70(w, 'DefaultAttributeIndex', 'int', 'Integer', '', pI(-1))
        p70(w, 'Lcl Translation', 'Lcl Translation', '', 'A', pD(0), pD(0), pD(0))
        p70(w, 'Lcl Rotation',    'Lcl Rotation',    '', 'A', pD(0), pD(0), pD(0))
        p70(w, 'Lcl Scaling',     'Lcl Scaling',     '', 'A', pD(1), pD(1), pD(1))
        p70(w, 'Visibility',     'Visibility',     '', 'A', pD(1))
      })
      nd(w, 'Shading', [pC(true)])
      nd(w, 'Culling', [pS('CullingOff')])
    })

    // ---- Bone LimbNode Models ----
    skeleton.bones.forEach((bone, i) => {
      // Lcl Translation must be in metres (the FBX Armature node has identity scale).
      // boneWorldMatricesNoScale contains each bone's world T×R with scale stripped, so:
      //   Root bones  (FBX parent = Armature at identity): Lcl Translation = world position.
      //   Child bones (FBX parent = parent LimbNode):       Lcl Translation = parent_world^-1 × world_pos.
      const parentBoneIdx = bone.parent ? boneToIdx.get(bone.parent) : undefined
      const worldPos = new THREE.Vector3().setFromMatrixPosition(boneWorldMatricesNoScale[i])
      if (parentBoneIdx !== undefined) {
        worldPos.applyMatrix4(
          new THREE.Matrix4().copy(boneWorldMatricesNoScale[parentBoneIdx]).invert()
        )
      }
      // Convert metres → centimetres to match UnitScaleFactor=1 (cm units).
      worldPos.multiplyScalar(100)
      // Lcl Rotation: bone.quaternion is the local rotation relative to its THREE.js parent.
      // For root bones the parent is the armature (no rotation), so quaternion = world rotation.
      // For child bones quaternion is relative to parent bone — both match FBX hierarchy.
      // Rotation is scale-independent so no correction is needed here.
      const [rx, ry, rz] = eulerDegXYZ(bone.quaternion)
      nd(w, 'Model', [
        pL(boneIds[i]),
        pS(fbxName(bone.name, 'Model')),   // class in name must be the base type 'Model'
        pS('LimbNode'),                     // sub-type in 3rd property
      ], (w) => {
        nd(w, 'Version', [pI(232)])
        nd(w, 'Properties70', [], (w) => {
          p70(w, 'RotationActive',        'bool', '', '',       pI(1))
          p70(w, 'InheritType',           'enum', '', '',       pI(1))
          p70(w, 'ScalingMax',            'Vector3D', 'Vector', '', pD(0), pD(0), pD(0))
          p70(w, 'DefaultAttributeIndex', 'int',  'Integer', '', pI(0))
          p70(w, 'Lcl Translation', 'Lcl Translation', '', 'A+',
            pD(worldPos.x), pD(worldPos.y), pD(worldPos.z))
          p70(w, 'Lcl Rotation',    'Lcl Rotation',    '', 'A+', pD(rx), pD(ry), pD(rz))
          p70(w, 'Lcl Scaling',     'Lcl Scaling',     '', 'A+',
            pD(bone.scale.x), pD(bone.scale.y), pD(bone.scale.z))
          p70(w, 'Visibility',     'Visibility',     '', 'A',  pD(1))
        })
        nd(w, 'Shading', [pC(true)])
        nd(w, 'Culling', [pS('CullingOff')])
      })
    })

    // ---- NodeAttribute (LimbNode) — one per bone, required by Unity to identify rig ----
    skeleton.bones.forEach((bone, i) => {
      nd(w, 'NodeAttribute', [
        pL(nodeAttrIds[i]),
        pS(fbxName(bone.name, 'NodeAttribute')),
        pS('LimbNode'),
      ], (w) => {
        nd(w, 'TypeFlags', [pS('Skeleton')])
      })
    })

    // ---- BindPose — Unity uses this to set up the skeleton's rest pose ----
    // BindPose must include ALL model nodes involved in the deformation:
    //   armature, all bones, all skinned mesh models.
    // All matrices are identity because:
    //   - Vertices are stored in bone-local space (see extractGeo + boneInverseMatrices).
    //   - TransformLink is identity.
    //   - The FBX skinning formula reduces to: vertex_final = bone_current × vertex_bone_local.
    //   - The skeleton's actual rest pose is encoded in the Lcl Translation hierarchy, not here.
    // Keeping BindPose identity is consistent with TransformLink = identity and avoids
    // discrepancies that cause Unity/Blender to recompute bind matrices incorrectly.
    nd(w, 'Pose', [
      pL(poseId),
      pS(fbxName('BIND_POSES', 'Pose')),
      pS('BindPose'),
    ], (w) => {
      nd(w, 'Type',        [pS('BindPose')])
      nd(w, 'Version',     [pI(100)])
      nd(w, 'NbPoseNodes', [pI(1 + nBones + nMeshes)])
      // Armature — identity (at world origin)
      nd(w, 'PoseNode', [], (w) => {
        nd(w, 'Node',   [pL(armatureId)])
        nd(w, 'Matrix', [pAD(MAT4_IDENTITY_FBX)])
      })
      // Bones — identity (matches TransformLink = identity; rest pose comes from Lcl chain)
      skeleton.bones.forEach((_, i) => {
        nd(w, 'PoseNode', [], (w) => {
          nd(w, 'Node',   [pL(boneIds[i])])
          nd(w, 'Matrix', [pAD(MAT4_IDENTITY_FBX)])
        })
      })
      // Mesh models — identity (vertices already in bone-local space, no extra transform)
      meshComps.forEach((_, mi) => {
        nd(w, 'PoseNode', [], (w) => {
          nd(w, 'Node',   [pL(meshModelIds[mi])])
          nd(w, 'Matrix', [pAD(MAT4_IDENTITY_FBX)])
        })
      })
    })

    // ---- Mesh Geometry, Models, Materials, Deformers ----
    meshComps.forEach((comp, mi) => {
      const gd       = geodata[mi]
      // Deduplicate mesh names: append _N suffix so every FBX object has a
      // unique name. Without this, Blender/Unity confuse materials and textures
      // when multiple bits share names like "geometry_0".
      const baseName = comp.originalName || `mesh_${mi}`
      const meshName = `${baseName}_${mi}`

      // -- Geometry --
      nd(w, 'Geometry', [
        pL(geoIds[mi]),
        pS(fbxName(meshName, 'Geometry')),
        pS('Mesh'),
      ], (w) => {
        nd(w, 'GeometryVersion', [pI(124)])
        nd(w, 'Vertices',          [pAD(gd.vertices)])
        nd(w, 'PolygonVertexIndex', [pAI(gd.polyIdx)])

        if (gd.normals.length > 0) {
          nd(w, 'LayerElementNormal', [pI(0)], (w) => {
            nd(w, 'Version',                     [pI(101)])
            nd(w, 'Name',                         [pS('')])
            nd(w, 'MappingInformationType',       [pS('ByPolygonVertex')])
            nd(w, 'ReferenceInformationType',     [pS('IndexToDirect')])
            nd(w, 'Normals',                      [pAD(gd.normals)])
            // NormalsIndex: each face-vertex references the control point normal
            nd(w, 'NormalsIndex',                 [pAI(gd.faceVerts)])
          })
        }

        if (gd.uvs.length > 0) {
          nd(w, 'LayerElementUV', [pI(0)], (w) => {
            nd(w, 'Version',                     [pI(101)])
            nd(w, 'Name',                         [pS('UVMap')])
            nd(w, 'MappingInformationType',       [pS('ByPolygonVertex')])
            nd(w, 'ReferenceInformationType',     [pS('IndexToDirect')])
            nd(w, 'UV',                           [pAD(gd.uvs)])
            // UVIndex: each face-vertex references the control point UV
            nd(w, 'UVIndex',                      [pAI(gd.faceVerts)])
          })
        }

        nd(w, 'LayerElementMaterial', [pI(0)], (w) => {
          nd(w, 'Version',                   [pI(101)])
          nd(w, 'Name',                       [pS('')])
          nd(w, 'MappingInformationType',     [pS('AllSame')])
          nd(w, 'ReferenceInformationType',   [pS('IndexToDirect')])
          nd(w, 'Materials',                  [pAI([0])])
        })

        nd(w, 'Layer', [pI(0)], (w) => {
          nd(w, 'Version', [pI(100)])
          if (gd.normals.length > 0) {
            nd(w, 'LayerElement', [], (w) => {
              nd(w, 'Type',       [pS('LayerElementNormal')])
              nd(w, 'TypedIndex', [pI(0)])
            })
          }
          if (gd.uvs.length > 0) {
            nd(w, 'LayerElement', [], (w) => {
              nd(w, 'Type',       [pS('LayerElementUV')])
              nd(w, 'TypedIndex', [pI(0)])
            })
          }
          nd(w, 'LayerElement', [], (w) => {
            nd(w, 'Type',       [pS('LayerElementMaterial')])
            nd(w, 'TypedIndex', [pI(0)])
          })
        })
      })

      // -- Mesh Model --
      nd(w, 'Model', [
        pL(meshModelIds[mi]),
        pS(fbxName(meshName, 'Model')),    // class in name must be the base type 'Model'
        pS('Mesh'),                         // sub-type in 3rd property
      ], (w) => {
        nd(w, 'Version', [pI(232)])
        nd(w, 'Properties70', [], (w) => {
          p70(w, 'DefaultAttributeIndex', 'int', 'Integer', '', pI(0))
          p70(w, 'Lcl Translation', 'Lcl Translation', '', 'A', pD(0), pD(0), pD(0))
          p70(w, 'Lcl Rotation',    'Lcl Rotation',    '', 'A', pD(0), pD(0), pD(0))
          p70(w, 'Lcl Scaling',     'Lcl Scaling',     '', 'A', pD(1), pD(1), pD(1))
          p70(w, 'Visibility',     'Visibility',     '', 'A', pD(1))
          p70(w, 'CastShadow',     'bool', '', 'A+', pI(1))
          p70(w, 'ReceiveShadow',  'bool', '', 'A+', pI(1))
        })
        nd(w, 'Shading', [pC(true)])
        nd(w, 'Culling', [pS('CullingOff')])
      })

      // -- Material (Phong) with PBR properties mapped from MeshStandardMaterial --
      // Unity's FBXMaterialDescriptionPreprocessor reads these P70 entries and maps
      // them to the Standard shader: DiffuseColor→_Color, Shininess→_Glossiness via
      // sqrt(shininess*0.01), EmissiveColor*EmissiveFactor→_EmissionColor, Opacity→_Color.a.
      let dr = 0.8, dg = 0.8, db = 0.8
      let roughness = 0.5
      let metalness = 0.0
      let opacity   = 1.0
      let er = 0.0, eg = 0.0, eb = 0.0
      let emissiveIntensity = 1.0

      const rawMat = Array.isArray(comp.mesh.material)
        ? comp.mesh.material[0]
        : comp.mesh.material
      if (rawMat) {
        const mat = rawMat as THREE.MeshStandardMaterial
        if (mat.color)    { dr = mat.color.r; dg = mat.color.g; db = mat.color.b }
        if (mat.roughness !== undefined) roughness = mat.roughness
        if (mat.metalness !== undefined) metalness = mat.metalness
        if (mat.opacity   !== undefined) opacity   = mat.opacity
        if (mat.emissive) { er = mat.emissive.r; eg = mat.emissive.g; eb = mat.emissive.b }
        if (mat.emissiveIntensity !== undefined) emissiveIntensity = mat.emissiveIntensity
      }

      // Blender's roughness→shininess formula (round-trips with Unity's sqrt(s*0.01)):
      //   shininess = ((1 - roughness) * 10) ^ 2
      const smoothness = (1.0 - roughness) * 10.0
      const shininess  = smoothness * smoothness  // 0..100 range

      nd(w, 'Material', [
        pL(matIds[mi]),
        pS(fbxName(meshName, 'Material')),
        pS(''),
      ], (w) => {
        nd(w, 'Version',      [pI(102)])
        nd(w, 'ShadingModel', [pS('Phong')])
        nd(w, 'MultiLayer',   [pI(0)])
        nd(w, 'Properties70', [], (w) => {
          // Diffuse / Albedo
          p70(w, 'DiffuseColor',  'Color',  '', 'A', pD(dr), pD(dg), pD(db))
          p70(w, 'DiffuseFactor', 'Number', '', 'A', pD(1))

          // Emissive
          p70(w, 'EmissiveColor',  'Color',  '', 'A', pD(er), pD(eg), pD(eb))
          p70(w, 'EmissiveFactor', 'Number', '', 'A', pD(emissiveIntensity))

          // Ambient (zeroed — not meaningful for PBR but expected by some importers)
          p70(w, 'AmbientColor',  'Color',  '', 'A', pD(0), pD(0), pD(0))
          p70(w, 'AmbientFactor', 'Number', '', 'A', pD(0))

          // Transparency
          p70(w, 'TransparentColor',    'Color',  '', 'A', pD(1 - opacity), pD(1 - opacity), pD(1 - opacity))
          p70(w, 'TransparencyFactor',  'Number', '', 'A', pD(1 - opacity))
          p70(w, 'Opacity',             'Number', '', 'A', pD(opacity))

          // Specular (derived from metalness for Phong model)
          p70(w, 'SpecularColor',  'Color',  '', 'A', pD(metalness), pD(metalness), pD(metalness))
          p70(w, 'SpecularFactor', 'Number', '', 'A', pD(1))

          // Shininess / Smoothness — Unity: glossiness = sqrt(shininess * 0.01)
          p70(w, 'Shininess',         'Number', '', 'A', pD(shininess))
          p70(w, 'ShininessExponent', 'Number', '', 'A', pD(shininess))

          // Reflection (metalness — Blender writes this, Unity doesn't read it in standard path
          // but other importers like Blender do)
          p70(w, 'ReflectionColor',  'Color',  '', 'A', pD(metalness), pD(metalness), pD(metalness))
          p70(w, 'ReflectionFactor', 'Number', '', 'A', pD(metalness))
        })
      })

      // -- Skin Deformer --
      nd(w, 'Deformer', [
        pL(skinIds[mi]),
        pS(fbxName(`Skin_${meshName}`, 'Deformer')),
        pS('Skin'),
      ], (w) => {
        nd(w, 'Version',           [pI(101)])
        nd(w, 'Link_DeformAcuracy', [pD(50)])
        nd(w, 'SkinningType',      [pS('Linear')])
      })

      // -- Cluster SubDeformers (one per bone with weights for this mesh) --
      gd.clusters.forEach((cluster, boneIdx) => {
        const bone = skeleton.bones[boneIdx]
        if (!bone) return
        const clusterId = clusterIdMaps[mi].get(boneIdx)!

        // TransformLink = bone world matrix at bind time (scale-free — FBX LimbNode Lcl Scaling = 1).

        nd(w, 'Deformer', [
          pL(clusterId),
          pS(fbxName(`Cluster_${bone.name}`, 'Deformer')),  // class must be base type 'Deformer'
          pS('Cluster'),
        ], (w) => {
          nd(w, 'Version',      [pI(100)])
          nd(w, 'UserData',     [pS(''), pS('')])
          nd(w, 'Indexes',      [pAI(cluster.indices)])
          nd(w, 'Weights',      [pAD(cluster.weights)])
          // Transform = bindShapeMatrix (geometry → deformer local space at bind).
          // rigidSkinMesh uses bind(skeleton, new Matrix4()) → identity bindMatrix.
          // Transform = bind shape matrix (geometry → deformer space at bind).
          // identity: mesh vertices are already in bone-local space (see extractGeo).
          nd(w, 'Transform',     [pAD(MAT4_IDENTITY_FBX)])
          // TransformLink = identity because vertices are stored in bone-local space.
          // With bone-local vertices, Unity's skinning: bone_current × identity × v_local
          // = bone_current × v_local = correct world position.
          nd(w, 'TransformLink', [pAD(MAT4_IDENTITY_FBX)])
        })
      })

      // -- Texture + Video objects for embedded images --
      // Blender's FBX exporter child order (encode_bin.py / fbx_data_texture_file_elements):
      //   Texture: Type, Version, TextureName, Media, FileName, RelativeFilename, Properties70
      //   Video:   Type, Properties70 (with Path), UseMipMap, Filename, RelativeFilename, Content
      // Matching Blender's exact ordering ensures maximum compatibility with all importers.
      for (const tex of meshTexEntries[mi]) {
        const videoFbxName = fbxName(tex.filename, 'Video')

        // Texture object — references the Video and carries UV settings
        nd(w, 'Texture', [
          pL(tex.texId),
          pS(fbxName(tex.filename, 'Texture')),
          pS(''),
        ], (w) => {
          nd(w, 'Type',            [pS('TextureVideoClip')])
          nd(w, 'Version',         [pI(202)])
          nd(w, 'TextureName',     [pS(fbxName(tex.filename, 'Texture'))])
          // Media links to the Video object by FBX name — critical for Unity extraction
          nd(w, 'Media',           [pS(videoFbxName)])
          nd(w, 'FileName',        [pS(tex.filename)])
          nd(w, 'RelativeFilename', [pS(tex.filename)])
          nd(w, 'ModelUVTranslation', [pD(0), pD(0)])
          nd(w, 'ModelUVScaling',     [pD(1), pD(1)])
          nd(w, 'Properties70', [], (w) => {
            p70(w, 'UseMaterial',    'bool', '', '', pI(1))
          })
        })

        // Video object — embeds the raw PNG bytes
        nd(w, 'Video', [
          pL(tex.videoId),
          pS(videoFbxName),
          pS('Clip'),
        ], (w) => {
          nd(w, 'Type',             [pS('Clip')])
          nd(w, 'Properties70', [], (w) => {
            p70(w, 'Path', 'KString', 'Url', '', pS(tex.filename))
          })
          nd(w, 'UseMipMap',        [pI(0)])
          nd(w, 'Filename',         [pS(tex.filename)])
          nd(w, 'RelativeFilename', [pS(tex.filename)])
          nd(w, 'Content',          [pR(tex.pngBytes)])
        })
      }
    })

  })  // end Objects

  // ---- Connections ----
  nd(w, 'Connections', [], (w) => {
    const oo = (srcId: number, dstId: number) =>
      nd(w, 'C', [pS('OO'), pL(srcId), pL(dstId)])
    const op = (srcId: number, dstId: number, prop: string) =>
      nd(w, 'C', [pS('OP'), pL(srcId), pL(dstId), pS(prop)])

    // Armature → scene root (id 0)
    oo(armatureId, 0)
    // BindPose → scene root
    oo(poseId, 0)

    // Bones → parent bone (or armature if root)
    skeleton.bones.forEach((bone, i) => {
      const parent = bone.parent
      const parentBoneIdx = parent ? boneToIdx.get(parent) : undefined
      const parentId = parentBoneIdx !== undefined ? boneIds[parentBoneIdx] : armatureId
      oo(boneIds[i], parentId)
      // NodeAttribute → bone model (required for Unity to identify bones as rig joints)
      oo(nodeAttrIds[i], boneIds[i])
    })

    // Mesh objects
    meshComps.forEach((_, mi) => {
      // Mesh model → armature (matching Blender FBX convention for skinned meshes).
      // Unity expects skinned mesh models to be children of the armature node so its
      // FBX importer correctly associates the SkinnedMeshRenderer with the skeleton.
      // The armature has identity Lcl transform so there is no positional difference.
      oo(meshModelIds[mi], armatureId)  // mesh model  → armature
      oo(geoIds[mi],  meshModelIds[mi]) // geometry    → mesh model
      oo(matIds[mi],  meshModelIds[mi]) // material    → mesh model
      oo(skinIds[mi], geoIds[mi])       // skin        → geometry

      // Clusters
      geodata[mi].clusters.forEach((_, boneIdx) => {
        const clusterId = clusterIdMaps[mi].get(boneIdx)!
        oo(clusterId,      skinIds[mi])  // cluster → skin
        oo(boneIds[boneIdx], clusterId)  // bone    → cluster
      })

      // Texture → Material (OP connection on property name)
      // Video → Texture (OO connection)
      // For normal maps, connect to BOTH "Bump" (legacy Unity ≤2021) AND "NormalMap"
      // (preferred by Unity ≥2022 FBXMaterialDescriptionPreprocessor). Using one connection
      // alone risks the normal map not being imported on some Unity versions.
      for (const tex of meshTexEntries[mi]) {
        op(tex.texId, matIds[mi], tex.propName)
        if (tex.propName === 'Bump') {
          op(tex.texId, matIds[mi], 'NormalMap')
        }
        oo(tex.videoId, tex.texId)
      }
    })
  })

  // ---- Takes (empty — no animations in v1) ----
  nd(w, 'Takes', [], (w) => {
    nd(w, 'Current', [pS('')])
  })

  // ---- Top-level null terminator ----
  w.zeros(13)

  // ---- Footer ----
  // The footer layout must match Blender's encode_bin.py exactly or Unity's
  // FBX SDK rejects the file as "corrupted". Layout:
  //
  //   1. _FOOT_ID: 16 fixed bytes (same as the constant in Blender's encoder)
  //   2. 4 null bytes
  //   3. Alignment padding to next 16-byte boundary (1–16 bytes, never 0)
  //   4. FBX version as uint32 LE
  //   5. 120 null bytes
  //   6. Final 16-byte magic (different from _FOOT_ID)

  // 1. _FOOT_ID
  w.bytes(new Uint8Array([
    0xFA, 0xBC, 0xAB, 0x09, 0xD0, 0xC8, 0xD4, 0x66,
    0xB1, 0x76, 0xFB, 0x83, 0x1C, 0xF7, 0x26, 0x7E,
  ]))

  // 2. Four null bytes
  w.zeros(4)

  // 3. Alignment padding: pad to next 16-byte boundary, but always >= 1 byte
  let pad = ((w.offset + 15) & ~15) - w.offset
  if (pad === 0) pad = 16
  w.zeros(pad)

  // 4. FBX version
  w.u32(7400)

  // 5. 120 null bytes
  w.zeros(120)

  // 6. Final magic (constant from Blender encode_bin.py)
  w.bytes(new Uint8Array([
    0xF8, 0x5A, 0x8C, 0x6A, 0xDE, 0xF5, 0xD9, 0x7E,
    0xEC, 0xE9, 0x0C, 0xE3, 0x75, 0x8F, 0x29, 0x0B,
  ]))

  // .result() calls Uint8Array.slice() which always creates a fresh ArrayBuffer.
  // The cast is safe — TypeScript's Uint8Array generic widens the buffer type to
  // ArrayBufferLike but slice() never produces SharedArrayBuffer.
  const bytes = w.result()
  return {
    blob: new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' }),
    debugCapture: fbxDebugCapture,
  }
}
