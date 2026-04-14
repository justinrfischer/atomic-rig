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

export function buildJointPaths(_bones: THREE.Bone[]): string[] {
  throw new Error('not implemented')
}

export function formatMatrix4d(_m: THREE.Matrix4): string {
  throw new Error('not implemented')
}

export function normalizeSkinWeights(
  _indices: Uint16Array | Uint8Array,
  _weights: Float32Array,
): { indices: Uint16Array; weights: Float32Array } {
  throw new Error('not implemented')
}

export function extractGeometry(_mesh: THREE.Mesh | THREE.SkinnedMesh): GeometryData {
  throw new Error('not implemented')
}

export function extractMaterialData(
  _mat: THREE.Material,
  _matIndex: number,
): { data: MaterialData; textures: TextureEntry[] } {
  throw new Error('not implemented')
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
