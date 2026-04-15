/**
 * USDA Exporter — writes USDSkel-rigged avatar to a .usdz archive
 *
 * Hand-written USDA (ASCII USD) serializer. No runtime dependencies.
 * Output is a store-only ZIP (.usdz) per the USDZ/PKzip spec.
 */

import * as THREE from 'three'
import type { ExportComponent } from './exportFormatter'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface TextureEntry {
  /** Path inside the .usdz archive, e.g. "textures/mat_0_diffuse.png" */
  archivePath: string
  /** Raw PNG bytes — populated async by exportAvatarUSD */
  data: Uint8Array
}

export interface MaterialData {
  diffuseColor:       [number, number, number]
  roughness:          number
  metallic:           number
  emissiveColor:      [number, number, number]
  opacity:            number
  clearcoat:          number
  clearcoatRoughness: number
  ior:                number
  diffuseMap?:    string  // archive path
  roughnessMap?:  string
  metallicMap?:   string
  normalMap?:     string
  aoMap?:         string
  emissiveMap?:   string
}

export interface GeometryData {
  points:            Float32Array
  normals:           Float32Array | null
  uvs:               Float32Array | null
  faceVertexCounts:  number[]
  faceVertexIndices: number[]
  /** Face ranges per materialIndex — empty for single-material meshes */
  groups: { faceStart: number; faceCount: number; materialIndex: number }[]
  skinIndices: Uint16Array  // 4 per vertex, flat
  skinWeights: Float32Array // 4 per vertex, flat, normalized
}

// ─── CRC-32 ──────────────────────────────────────────────────────────────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let j = 0; j < 8; j++) c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    t[i] = c
  }
  return t
})()

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

// ─── Stubs (replaced task by task) ───────────────────────────────────────────

export function buildJointPaths(bones: THREE.Bone[]): string[] {
  return bones.map(bone => {
    const parts: string[] = []
    let cur: THREE.Object3D | null = bone
    while (cur instanceof THREE.Bone) {
      parts.unshift(cur.name)
      cur = cur.parent
    }
    return parts.join('/')
  })
}

/**
 * Format a THREE.Matrix4 as a USD matrix4d literal (row-major).
 *
 * THREE.Matrix4.elements is column-major:
 *   [m00,m10,m20,m30, m01,m11,m21,m31, m02,m12,m22,m32, m03,m13,m23,m33]
 * USD stores matrices row-major; translation lands in the last row.
 * Reading elements in groups of 4 (transposing) gives the correct USD layout:
 *   USD row 0 = (e[0], e[1], e[2], e[3])
 *   USD row 1 = (e[4], e[5], e[6], e[7])
 *   USD row 2 = (e[8], e[9], e[10], e[11])
 *   USD row 3 = (e[12], e[13], e[14], e[15])  ← translation + 1
 */
export function formatMatrix4d(m: THREE.Matrix4): string {
  const e = m.elements
  const f = (v: number) => parseFloat(v.toFixed(7)).toString()
  const row = (a: number, b: number, c: number, d: number) =>
    `(${f(a)}, ${f(b)}, ${f(c)}, ${f(d)})`
  return (
    `( ${row(e[0],  e[1],  e[2],  e[3])}, ` +
        `${row(e[4],  e[5],  e[6],  e[7])}, ` +
        `${row(e[8],  e[9],  e[10], e[11])}, ` +
        `${row(e[12], e[13], e[14], e[15])} )`
  )
}

export function normalizeSkinWeights(
  indices: Uint16Array | Uint8Array,
  weights: Float32Array,
): { indices: Uint16Array; weights: Float32Array } {
  const outI = new Uint16Array(indices)
  const outW = new Float32Array(weights)
  const count = outW.length / 4
  for (let i = 0; i < count; i++) {
    const b = i * 4
    const sum = outW[b] + outW[b+1] + outW[b+2] + outW[b+3]
    if (sum < 1e-6) {
      outW[b] = 1.0
    } else if (Math.abs(sum - 1.0) > 1e-5) {
      outW[b] /= sum; outW[b+1] /= sum; outW[b+2] /= sum; outW[b+3] /= sum
    }
  }
  return { indices: outI, weights: outW }
}

export function extractGeometry(mesh: THREE.Mesh | THREE.SkinnedMesh): GeometryData {
  const geo = mesh.geometry
  const pos = geo.attributes.position as THREE.BufferAttribute
  const nrm = geo.attributes.normal   as THREE.BufferAttribute | undefined
  const uv  = geo.attributes.uv       as THREE.BufferAttribute | undefined
  const si  = geo.attributes.skinIndex  as THREE.BufferAttribute | undefined
  const sw  = geo.attributes.skinWeight as THREE.BufferAttribute | undefined

  const faceVertexIndices: number[] = []
  const faceVertexCounts: number[]  = []
  if (geo.index) {
    const idx = geo.index.array
    for (let i = 0; i < idx.length; i += 3) {
      faceVertexIndices.push(idx[i], idx[i+1], idx[i+2])
      faceVertexCounts.push(3)
    }
  } else {
    for (let i = 0; i < pos.count; i += 3) {
      faceVertexIndices.push(i, i+1, i+2)
      faceVertexCounts.push(3)
    }
  }

  const groups = (geo.groups ?? [])
    .map(g => ({
      faceStart:     Math.floor(g.start / 3),
      faceCount:     Math.floor(g.count / 3),
      materialIndex: g.materialIndex ?? 0,
    }))
    .filter(g => g.faceCount > 0)

  const rawI = si ? (si.array as Uint16Array | Uint8Array) : new Uint16Array(pos.count * 4)
  const rawW = sw ? (sw.array as Float32Array) : (() => { const w = new Float32Array(pos.count * 4); for (let i = 0; i < pos.count; i++) w[i * 4] = 1; return w })()
  const { indices: skinIndices, weights: skinWeights } = normalizeSkinWeights(rawI, rawW)

  return {
    points:            new Float32Array(pos.array),
    normals:           nrm ? new Float32Array(nrm.array) : null,
    uvs:               uv  ? new Float32Array(uv.array)  : null,
    faceVertexCounts,
    faceVertexIndices,
    groups,
    skinIndices,
    skinWeights,
  }
}

export function extractMaterialData(
  mat: THREE.Material,
  matIndex: number,
): { data: MaterialData; textures: TextureEntry[] } {
  const std  = mat as THREE.MeshStandardMaterial
  const phys = mat as THREE.MeshPhysicalMaterial
  const textures: TextureEntry[] = []

  // Register a texture slot — returns archive path if the slot has an image, else undefined.
  // Texture bytes are populated async in exportAvatarUSD.
  const slot = (tex: THREE.Texture | null | undefined, name: string): string | undefined => {
    if (!tex?.image) return undefined
    const p = `textures/mat_${matIndex}_${name}.png`
    textures.push({ archivePath: p, data: new Uint8Array(0) })
    return p
  }

  const emissive = std.emissive ?? new THREE.Color(0, 0, 0)
  const ei = std.emissiveIntensity ?? 0

  const data: MaterialData = {
    diffuseColor:       [std.color?.r ?? 1, std.color?.g ?? 1, std.color?.b ?? 1],
    roughness:          std.roughness   ?? 0.5,
    metallic:           std.metalness   ?? 0.0,
    emissiveColor:      [emissive.r * ei, emissive.g * ei, emissive.b * ei],
    opacity:            (std.transparent ?? false) ? (std.opacity ?? 1.0) : 1.0,
    clearcoat:          phys.clearcoat          ?? 0.0,
    clearcoatRoughness: phys.clearcoatRoughness ?? 0.0,
    ior:                phys.ior                ?? 1.5,
    diffuseMap:   slot(std.map,          'diffuse'),
    roughnessMap: slot(std.roughnessMap, 'roughness'),
    metallicMap:  slot(std.metalnessMap, 'metallic'),
    normalMap:    slot(std.normalMap,    'normal'),
    aoMap:        slot(std.aoMap,        'ao'),
    emissiveMap:  slot(std.emissiveMap,  'emissive'),
  }

  return { data, textures }
}

export function serializeUSDA(
  _skelComp: ExportComponent,
  _meshComps: ExportComponent[],
  _jointPaths: string[],
): { usda: string; textures: TextureEntry[] } {
  throw new Error('not implemented')
}

export function packUSDZ(usda: string, textures: TextureEntry[]): ArrayBuffer {
  const enc = new TextEncoder()
  const ALIGN = 64

  const files: { name: Uint8Array; data: Uint8Array }[] = [
    { name: enc.encode('avatar.usda'), data: enc.encode(usda) },
    ...textures.map(t => ({ name: enc.encode(t.archivePath), data: t.data })),
  ]

  // ── Pass 1: compute local header offsets ───────────────────────────────────
  const entries: { name: Uint8Array; data: Uint8Array; crc: number; localOffset: number; extraLen: number }[] = []
  let pos = 0
  for (const f of files) {
    // Local file header = 30 bytes + name + extra.
    // File data must start at a multiple of ALIGN.
    const headerBase = pos + 30 + f.name.length
    const extraLen = (ALIGN - (headerBase % ALIGN)) % ALIGN
    entries.push({ ...f, crc: crc32(f.data), localOffset: pos, extraLen })
    pos += 30 + f.name.length + extraLen + f.data.length
  }

  const cdOffset = pos
  const cdSize = entries.reduce((s, e) => s + 46 + e.name.length, 0)
  const buf = new ArrayBuffer(cdOffset + cdSize + 22)
  const dv  = new DataView(buf)
  const u8  = new Uint8Array(buf)

  const w16 = (o: number, v: number) => dv.setUint16(o, v, true)
  const w32 = (o: number, v: number) => dv.setUint32(o, v, true)

  // ── Pass 2: write local headers + file data ───────────────────────────────
  pos = 0
  for (const e of entries) {
    w32(pos,      0x04034b50)
    w16(pos + 4,  20)             // version needed
    w16(pos + 6,  0)              // flags
    w16(pos + 8,  0)              // compression: stored
    w16(pos + 10, 0)              // mod time
    w16(pos + 12, 0)              // mod date
    w32(pos + 14, e.crc)
    w32(pos + 18, e.data.length)  // compressed size
    w32(pos + 22, e.data.length)  // uncompressed size
    w16(pos + 26, e.name.length)
    w16(pos + 28, e.extraLen)
    u8.set(e.name, pos + 30)
    pos += 30 + e.name.length + e.extraLen
    u8.set(e.data, pos)
    pos += e.data.length
  }

  // ── Pass 3: central directory ─────────────────────────────────────────────
  for (const e of entries) {
    w32(pos,      0x02014b50)
    w16(pos + 4,  20)             // version made by
    w16(pos + 6,  20)             // version needed
    w16(pos + 8,  0)              // flags
    w16(pos + 10, 0)              // compression
    w16(pos + 12, 0)              // mod time
    w16(pos + 14, 0)              // mod date
    w32(pos + 16, e.crc)
    w32(pos + 20, e.data.length)
    w32(pos + 24, e.data.length)
    w16(pos + 28, e.name.length)
    w16(pos + 30, 0)              // extra
    w16(pos + 32, 0)              // comment
    w16(pos + 34, 0)              // disk start
    w16(pos + 36, 0)              // internal attrs
    w32(pos + 38, 0)              // external attrs
    w32(pos + 42, e.localOffset)
    u8.set(e.name, pos + 46)
    pos += 46 + e.name.length
  }

  // ── End of central directory ──────────────────────────────────────────────
  w32(pos,      0x06054b50)
  w16(pos + 4,  0)
  w16(pos + 6,  0)
  w16(pos + 8,  entries.length)
  w16(pos + 10, entries.length)
  w32(pos + 12, cdSize)
  w32(pos + 16, cdOffset)
  w16(pos + 20, 0)

  return buf
}

export async function exportAvatarUSD(
  _formatted: ExportComponent[],
  _avatarName: string,
): Promise<{ blob: Blob; filename: string }> {
  throw new Error('not implemented')
}
