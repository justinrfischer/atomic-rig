/**
 * Generates GLB files for primitive shapes using manual binary encoding.
 * No browser APIs required — runs in plain Node.js.
 * Run: node scripts/generate-primitives.mjs
 * Output: public/models/primitives/
 */

import { writeFileSync, mkdirSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT_DIR = resolve(__dirname, '../public/models/primitives')
mkdirSync(OUT_DIR, { recursive: true })

// ─── Minimal GLB encoder ────────────────────────────────────────────────────

/** Encode a mesh (positions Float32, indices Uint16, normals Float32) as a GLB. */
function encodeGLB(positions, normals, indices) {
  // Build binary buffer: positions + normals + indices
  const posBytes = positions.length * 4
  const normBytes = normals.length * 4
  const idxBytes = Math.ceil(indices.length * 2 / 4) * 4  // pad to 4
  const binBufLen = posBytes + normBytes + idxBytes

  const bin = Buffer.alloc(binBufLen, 0)
  let offset = 0
  for (const v of positions) { bin.writeFloatLE(v, offset); offset += 4 }
  for (const v of normals)   { bin.writeFloatLE(v, offset); offset += 4 }
  for (const v of indices)   { bin.writeUInt16LE(v, offset); offset += 2 }

  const vertexCount = positions.length / 3
  const indexCount  = indices.length

  // Compute bounding box of positions
  let minX = Infinity, minY = Infinity, minZ = Infinity
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
  for (let i = 0; i < positions.length; i += 3) {
    if (positions[i]   < minX) minX = positions[i]
    if (positions[i]   > maxX) maxX = positions[i]
    if (positions[i+1] < minY) minY = positions[i+1]
    if (positions[i+1] > maxY) maxY = positions[i+1]
    if (positions[i+2] < minZ) minZ = positions[i+2]
    if (positions[i+2] > maxZ) maxZ = positions[i+2]
  }

  const gltf = {
    asset: { version: '2.0', generator: 'AtomicRig-primitive-gen' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{
      name: 'primitive',
      primitives: [{
        attributes: { POSITION: 0, NORMAL: 1 },
        indices: 2,
        mode: 4,  // TRIANGLES
        material: 0,
      }]
    }],
    materials: [{
      name: 'default',
      pbrMetallicRoughness: {
        baseColorFactor: [0.231, 0.510, 0.965, 1.0],
        metallicFactor: 0.95,
        roughnessFactor: 0.15,
      },
    }],
    accessors: [
      // 0: POSITION
      {
        bufferView: 0, componentType: 5126 /* FLOAT */, count: vertexCount,
        type: 'VEC3',
        min: [minX, minY, minZ], max: [maxX, maxY, maxZ],
      },
      // 1: NORMAL
      {
        bufferView: 1, componentType: 5126, count: vertexCount, type: 'VEC3',
      },
      // 2: indices
      {
        bufferView: 2, componentType: 5123 /* UNSIGNED_SHORT */, count: indexCount, type: 'SCALAR',
      },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0,                      byteLength: posBytes,  target: 34962 /* ARRAY_BUFFER */ },
      { buffer: 0, byteOffset: posBytes,                byteLength: normBytes, target: 34962 },
      { buffer: 0, byteOffset: posBytes + normBytes,    byteLength: indices.length * 2, target: 34963 /* ELEMENT_ARRAY_BUFFER */ },
    ],
    buffers: [{ byteLength: binBufLen }],
  }

  const jsonStr = JSON.stringify(gltf)
  const jsonPadLen = Math.ceil(jsonStr.length / 4) * 4
  const jsonBuf = Buffer.alloc(jsonPadLen, 0x20)  // pad with spaces
  Buffer.from(jsonStr).copy(jsonBuf)

  const binPadLen = Math.ceil(binBufLen / 4) * 4
  const binPadded = Buffer.alloc(binPadLen, 0)
  bin.copy(binPadded)

  const totalLen = 12 + 8 + jsonPadLen + 8 + binPadLen
  const out = Buffer.alloc(totalLen)
  let p = 0

  // Header
  out.writeUInt32LE(0x46546C67, p); p += 4  // magic 'glTF'
  out.writeUInt32LE(2, p);          p += 4  // version
  out.writeUInt32LE(totalLen, p);   p += 4  // length

  // JSON chunk
  out.writeUInt32LE(jsonPadLen, p); p += 4
  out.writeUInt32LE(0x4E4F534A, p); p += 4  // 'JSON'
  jsonBuf.copy(out, p);             p += jsonPadLen

  // BIN chunk
  out.writeUInt32LE(binPadLen, p);  p += 4
  out.writeUInt32LE(0x004E4942, p); p += 4  // 'BIN\0'
  binPadded.copy(out, p)

  return out
}

// ─── Geometry generators ────────────────────────────────────────────────────

function buildBox(w = 1, h = 1, d = 1) {
  const hw = w / 2, hh = h / 2, hd = d / 2
  // 6 faces × 4 verts = 24 verts, 6 faces × 2 tris × 3 idx = 36 indices
  const positions = []
  const normals   = []
  const indices   = []

  const faces = [
    { n: [ 0, 0, 1], verts: [[-hw,-hh, hd],[hw,-hh, hd],[hw, hh, hd],[-hw, hh, hd]] },
    { n: [ 0, 0,-1], verts: [[ hw,-hh,-hd],[-hw,-hh,-hd],[-hw, hh,-hd],[hw, hh,-hd]] },
    { n: [ 0, 1, 0], verts: [[-hw, hh, hd],[hw, hh, hd],[hw, hh,-hd],[-hw, hh,-hd]] },
    { n: [ 0,-1, 0], verts: [[-hw,-hh,-hd],[hw,-hh,-hd],[hw,-hh, hd],[-hw,-hh, hd]] },
    { n: [ 1, 0, 0], verts: [[ hw,-hh, hd],[hw,-hh,-hd],[hw, hh,-hd],[hw, hh, hd]] },
    { n: [-1, 0, 0], verts: [[-hw,-hh,-hd],[-hw,-hh, hd],[-hw, hh, hd],[-hw, hh,-hd]] },
  ]

  let base = 0
  for (const { n, verts } of faces) {
    for (const v of verts) { positions.push(...v); normals.push(...n) }
    indices.push(base, base+1, base+2, base, base+2, base+3)
    base += 4
  }
  return { positions, normals, indices }
}

function buildSphere(radius = 0.5, latSegs = 16, lonSegs = 32) {
  const positions = [], normals = [], indices = []
  for (let lat = 0; lat <= latSegs; lat++) {
    const theta = (lat / latSegs) * Math.PI
    const sinT = Math.sin(theta), cosT = Math.cos(theta)
    for (let lon = 0; lon <= lonSegs; lon++) {
      const phi = (lon / lonSegs) * 2 * Math.PI
      const sinP = Math.sin(phi), cosP = Math.cos(phi)
      const x = cosP * sinT, y = cosT, z = sinP * sinT
      positions.push(x * radius, y * radius, z * radius)
      normals.push(x, y, z)
    }
  }
  for (let lat = 0; lat < latSegs; lat++) {
    for (let lon = 0; lon < lonSegs; lon++) {
      const a = lat * (lonSegs + 1) + lon
      const b = a + lonSegs + 1
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  return { positions, normals, indices }
}

function buildCylinder(radiusTop = 0.5, radiusBot = 0.5, height = 1, segs = 32) {
  const positions = [], normals = [], indices = []
  const hh = height / 2

  // Side
  for (let i = 0; i <= segs; i++) {
    const phi = (i / segs) * 2 * Math.PI
    const x = Math.cos(phi), z = Math.sin(phi)
    // slope normal
    const slope = (radiusBot - radiusTop) / height
    const ny = slope / Math.sqrt(1 + slope * slope)
    const nr = 1 / Math.sqrt(1 + slope * slope)
    positions.push(x * radiusTop, hh, z * radiusTop)
    normals.push(x * nr, ny, z * nr)
    positions.push(x * radiusBot, -hh, z * radiusBot)
    normals.push(x * nr, ny, z * nr)
  }
  const sideVerts = (segs + 1) * 2
  for (let i = 0; i < segs; i++) {
    const a = i * 2
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
  }

  // Top cap
  const topCenter = sideVerts
  positions.push(0, hh, 0); normals.push(0, 1, 0)
  for (let i = 0; i <= segs; i++) {
    const phi = (i / segs) * 2 * Math.PI
    positions.push(Math.cos(phi) * radiusTop, hh, Math.sin(phi) * radiusTop)
    normals.push(0, 1, 0)
  }
  for (let i = 0; i < segs; i++) {
    indices.push(topCenter, topCenter + 1 + i, topCenter + 2 + i)
  }

  // Bottom cap
  const botCenter = topCenter + segs + 2
  positions.push(0, -hh, 0); normals.push(0, -1, 0)
  for (let i = 0; i <= segs; i++) {
    const phi = (i / segs) * 2 * Math.PI
    positions.push(Math.cos(phi) * radiusBot, -hh, Math.sin(phi) * radiusBot)
    normals.push(0, -1, 0)
  }
  for (let i = 0; i < segs; i++) {
    indices.push(botCenter, botCenter + 2 + i, botCenter + 1 + i)
  }

  return { positions, normals, indices }
}

function buildCapsule(radius = 0.3, halfLen = 0.2, capSegs = 8, radSegs = 32) {
  // Cylinder body + hemisphere caps
  const { positions: cPos, normals: cNorm, indices: cIdx } = buildCylinder(radius, radius, halfLen * 2, radSegs)
  // Top hemisphere
  const tPos = [], tNorm = [], tIdx = []
  const tBase = cPos.length / 3
  for (let lat = 0; lat <= capSegs; lat++) {
    const theta = (lat / capSegs) * (Math.PI / 2)
    const sinT = Math.sin(theta), cosT = Math.cos(theta)
    for (let lon = 0; lon <= radSegs; lon++) {
      const phi = (lon / radSegs) * 2 * Math.PI
      const x = Math.cos(phi) * sinT, y = cosT, z = Math.sin(phi) * sinT
      tPos.push(x * radius, halfLen + y * radius, z * radius)
      tNorm.push(x, y, z)
    }
  }
  for (let lat = 0; lat < capSegs; lat++) {
    for (let lon = 0; lon < radSegs; lon++) {
      const a = tBase + lat * (radSegs + 1) + lon
      const b = a + radSegs + 1
      tIdx.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  // Bottom hemisphere
  const bPos = [], bNorm = [], bIdx = []
  const bBase = cPos.length / 3 + tPos.length / 3
  for (let lat = 0; lat <= capSegs; lat++) {
    const theta = (lat / capSegs) * (Math.PI / 2)
    const sinT = Math.sin(theta), cosT = Math.cos(theta)
    for (let lon = 0; lon <= radSegs; lon++) {
      const phi = (lon / radSegs) * 2 * Math.PI
      const x = Math.cos(phi) * sinT, y = cosT, z = Math.sin(phi) * sinT
      bPos.push(x * radius, -halfLen - y * radius, z * radius)
      bNorm.push(x, -y, z)
    }
  }
  for (let lat = 0; lat < capSegs; lat++) {
    for (let lon = 0; lon < radSegs; lon++) {
      const a = bBase + lat * (radSegs + 1) + lon
      const b = a + radSegs + 1
      bIdx.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }

  return {
    positions: [...cPos, ...tPos, ...bPos],
    normals:   [...cNorm, ...tNorm, ...bNorm],
    indices:   [...cIdx, ...tIdx, ...bIdx],
  }
}

function buildCone(radius = 0.5, height = 1, segs = 32) {
  return buildCylinder(0, radius, height, segs)
}

function buildTorus(radius = 0.4, tube = 0.15, radSegs = 16, tubSegs = 64) {
  const positions = [], normals = [], indices = []
  for (let j = 0; j <= radSegs; j++) {
    const phi = (j / radSegs) * 2 * Math.PI
    const cosPhi = Math.cos(phi), sinPhi = Math.sin(phi)
    for (let i = 0; i <= tubSegs; i++) {
      const theta = (i / tubSegs) * 2 * Math.PI
      const cosTheta = Math.cos(theta), sinTheta = Math.sin(theta)
      const x = (radius + tube * cosTheta) * cosPhi
      const y = tube * sinTheta
      const z = (radius + tube * cosTheta) * sinPhi
      positions.push(x, y, z)
      normals.push(cosTheta * cosPhi, sinTheta, cosTheta * sinPhi)
    }
  }
  for (let j = 0; j < radSegs; j++) {
    for (let i = 0; i < tubSegs; i++) {
      const a = (tubSegs + 1) * j + i
      const b = (tubSegs + 1) * (j + 1) + i
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  return { positions, normals, indices }
}

// ─── Write files ────────────────────────────────────────────────────────────

const primitives = [
  { name: 'box',      geom: buildBox() },
  { name: 'sphere',   geom: buildSphere() },
  { name: 'cylinder', geom: buildCylinder() },
  { name: 'capsule',  geom: buildCapsule() },
  { name: 'cone',     geom: buildCone() },
  { name: 'torus',    geom: buildTorus() },
]

console.log('Generating primitive GLBs…')
for (const { name, geom } of primitives) {
  const glb = encodeGLB(geom.positions, geom.normals, geom.indices)
  writeFileSync(`${OUT_DIR}/${name}.glb`, glb)
  console.log(`  ✓ ${name}.glb  (${geom.indices.length / 3} tris)`)
}
console.log(`Done → ${OUT_DIR}`)

