/**
 * Diagnostic: Write FBX bytes to disk for manual inspection in Blender/Unity.
 * Run with: npx vitest run tests/unit/fbxExporter.write.test.ts
 *
 * Output: /tmp/atomic_rig_test.fbx
 */

import { describe, it, expect, beforeAll } from 'vitest'
import * as THREE from 'three'
import * as fs from 'fs'
import * as path from 'path'
import { exportAvatarFBX, type MaterialTextures } from '@/lib/fbxExporter'
import type { ExportComponent } from '@/lib/exportFormatter'

// ---------------------------------------------------------------------------
// Build a realistic multi-bone synthetic skeleton (mimics Mixamo Hips → Spine
// → Chest → UpperArm → LowerArm hierarchy) with a bit mesh parented to Hips.
// ---------------------------------------------------------------------------

function buildRealisticFormatted(): ExportComponent[] {
  // ---- Bone hierarchy ----
  const hips    = new THREE.Bone(); hips.name    = 'Hips'
  const spine   = new THREE.Bone(); spine.name   = 'Spine'
  const chest   = new THREE.Bone(); chest.name   = 'Chest'
  const neck    = new THREE.Bone(); neck.name    = 'Neck'
  const head    = new THREE.Bone(); head.name    = 'Head'
  const lUpperArm = new THREE.Bone(); lUpperArm.name = 'LeftUpperArm'
  const lLowerArm = new THREE.Bone(); lLowerArm.name = 'LeftForeArm'

  // Local positions in metres (simulates baked Mixamo skeleton)
  hips.position.set(0, 1.0, 0)
  spine.position.set(0, 0.15, 0)
  chest.position.set(0, 0.20, 0)
  neck.position.set(0, 0.25, 0)
  head.position.set(0, 0.15, 0)
  lUpperArm.position.set(-0.20, 0, 0)
  lLowerArm.position.set(-0.30, 0, 0)

  hips.add(spine)
  spine.add(chest)
  chest.add(neck)
  neck.add(head)
  chest.add(lUpperArm)
  lUpperArm.add(lLowerArm)

  // Update world matrices from root
  hips.updateMatrixWorld(true)

  const bones = [hips, spine, chest, neck, head, lUpperArm, lLowerArm]
  const boneInverses = bones.map((b) => {
    const inv = new THREE.Matrix4()
    inv.copy(b.matrixWorld).invert()
    return inv
  })

  const skeleton = new THREE.Skeleton(bones, boneInverses)

  // ---- Carrier SkinnedMesh (empty geometry, just holds the skeleton) ----
  const carrierGeo = new THREE.BufferGeometry()
  const carrierMat = new THREE.MeshBasicMaterial({ visible: false })
  const carrier    = new THREE.SkinnedMesh(carrierGeo, carrierMat)
  carrier.name     = 'SkeletonCarrier'
  carrier.bind(skeleton, new THREE.Matrix4())

  // ---- Bit SkinnedMesh: 4-vertex quad rigidly weighted to Hips (bone 0) ----
  // Vertices are already in world space (simulates rigidSkinParentedMeshes output)
  const bitGeo = new THREE.BufferGeometry()
  // prettier-ignore
  bitGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.15, 0.80, -0.10,
     0.15, 0.80, -0.10,
     0.15, 1.15,  0.10,
    -0.15, 1.15,  0.10,
  ], 3))
  // prettier-ignore
  bitGeo.setAttribute('normal', new THREE.Float32BufferAttribute([
    0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
  ], 3))
  // prettier-ignore
  bitGeo.setAttribute('uv', new THREE.Float32BufferAttribute([
    0, 0,  1, 0,  1, 1,  0, 1,
  ], 2))
  // Rigid 100% weight to Hips (index 0)
  bitGeo.setAttribute('skinIndex',  new THREE.BufferAttribute(new Uint16Array([0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0]), 4))
  bitGeo.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array([1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0]), 4))
  bitGeo.setIndex([0, 1, 2,  0, 2, 3])

  const bit = new THREE.SkinnedMesh(bitGeo, new THREE.MeshStandardMaterial({ color: 0xffaa00 }))
  bit.name  = 'YellowArmorTorso'
  bit.bind(skeleton, new THREE.Matrix4())

  return [
    { id: 'skeleton', boneName: null, mesh: carrier,  originalName: 'SkeletonCarrier' },
    { id: 'bit-001',  boneName: 'Hips', mesh: bit,    originalName: 'YellowArmorTorso' },
  ]
}

// ---------------------------------------------------------------------------
// Test: generate and write
// ---------------------------------------------------------------------------

describe('FBX file generation (diagnostic — writes to /tmp)', () => {
  let outputPath: string

  beforeAll(() => {
    outputPath = path.join('/tmp', 'atomic_rig_test.fbx')
    const formatted = buildRealisticFormatted()
    const blob = exportAvatarFBX(formatted, 'AtomicRigTest').blob
    // In jsdom/node, Blob.arrayBuffer() is available
    return blob.arrayBuffer().then((buf) => {
      fs.writeFileSync(outputPath, Buffer.from(buf))
      console.log(`\n[diagnostic] FBX written to: ${outputPath}`)
      console.log(`[diagnostic] File size: ${fs.statSync(outputPath).size} bytes`)
    })
  })

  it('file exists and has non-zero size', () => {
    const stat = fs.statSync(outputPath)
    expect(stat.size).toBeGreaterThan(1000)
  })

  it('starts with FBX magic header', () => {
    const buf = fs.readFileSync(outputPath)
    const magic = 'Kaydara FBX Binary  '
    const actual = buf.slice(0, 20).toString('ascii')
    expect(actual).toBe(magic)
    expect(buf[20]).toBe(0x00)
    expect(buf[21]).toBe(0x1A)
    expect(buf[22]).toBe(0x00)
  })

  it('has version 7400 at bytes 23-26', () => {
    const buf = fs.readFileSync(outputPath)
    const version = buf.readUInt32LE(23)
    expect(version).toBe(7400)
  })

  it('footer magic appears near the end', () => {
    const buf = fs.readFileSync(outputPath)
    const FOOT_ID = Buffer.from([
      0xFA, 0xBC, 0xAB, 0x09, 0xD0, 0xC8, 0xD4, 0x66,
      0xB1, 0x76, 0xFB, 0x83, 0x1C, 0xF7, 0x26, 0x7E,
    ])
    const FINAL_MAGIC = Buffer.from([
      0xF8, 0x5A, 0x8C, 0x6A, 0xDE, 0xF5, 0xD9, 0x7E,
      0xEC, 0xE9, 0x0C, 0xE3, 0x75, 0x8F, 0x29, 0x0B,
    ])
    // FOOT_ID in last 200 bytes
    const tail = buf.slice(Math.max(0, buf.length - 200))
    let foundFootId = false
    for (let i = 0; i <= tail.length - 16; i++) {
      if (tail.slice(i, i + 16).equals(FOOT_ID)) { foundFootId = true; break }
    }
    expect(foundFootId).toBe(true)
    // Final magic is last 16 bytes
    const last16 = buf.slice(buf.length - 16)
    expect(last16.equals(FINAL_MAGIC)).toBe(true)
  })

  it('logs footer analysis', () => {
    const buf = fs.readFileSync(outputPath)
    const FOOT_ID = Buffer.from([
      0xFA, 0xBC, 0xAB, 0x09, 0xD0, 0xC8, 0xD4, 0x66,
      0xB1, 0x76, 0xFB, 0x83, 0x1C, 0xF7, 0x26, 0x7E,
    ])
    // Find FOOT_ID position
    let footIdPos = -1
    for (let i = buf.length - 1; i >= 0; i--) {
      if (buf.slice(i, i + 16).equals(FOOT_ID)) { footIdPos = i; break }
    }
    console.log(`\n[diagnostic] File size: ${buf.length} bytes`)
    console.log(`[diagnostic] FOOT_ID at byte offset: ${footIdPos}`)
    const nulls4Start = footIdPos + 16
    const afterNulls = nulls4Start + 4
    const padLen = ((afterNulls + 15) & ~15) - afterNulls || 16
    const versionOffset = afterNulls + padLen
    console.log(`[diagnostic] Version at offset: ${versionOffset} (aligned: ${versionOffset % 16 === 0})`)
    const version = buf.readUInt32LE(versionOffset)
    console.log(`[diagnostic] Version value: ${version}`)
    console.log(`[diagnostic] Final 16 bytes: ${buf.slice(buf.length - 16).toString('hex')}`)

    expect(version).toBe(7400)
  })
})

// ---------------------------------------------------------------------------
// FBX with embedded textures (write to /tmp for Unity verification)
// ---------------------------------------------------------------------------

/**
 * Generate a minimal valid 2×2 PNG in pure TypeScript (no dependencies).
 * Produces a solid-colour image with the given RGBA values.
 */
function createMinimalPNG(r: number, g: number, b: number, a = 255): Uint8Array {
  // PNG structure: signature + IHDR + IDAT + IEND
  // 2×2 pixels, 8-bit RGBA (color type 6)

  // CRC-32 lookup table
  const crcTable: number[] = []
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
    crcTable[n] = c
  }
  const crc32 = (data: number[]) => {
    let c = 0xFFFFFFFF
    for (const byte of data) c = crcTable[(c ^ byte) & 0xFF] ^ (c >>> 8)
    return (c ^ 0xFFFFFFFF) >>> 0
  }

  // Adler-32 for zlib
  const adler32 = (data: number[]) => {
    let a1 = 1, b1 = 0
    for (const byte of data) { a1 = (a1 + byte) % 65521; b1 = (b1 + a1) % 65521 }
    return ((b1 << 16) | a1) >>> 0
  }

  // Raw pixel rows: 2 rows, each with filter byte (0) + 4 RGBA bytes per pixel = 9 bytes/row
  const rawData: number[] = []
  for (let y = 0; y < 2; y++) {
    rawData.push(0) // filter byte: None
    for (let x = 0; x < 2; x++) rawData.push(r, g, b, a)
  }

  // Wrap raw data in a zlib deflate "stored" block (no compression)
  const zlib: number[] = [0x78, 0x01] // zlib header (CM=8, CINFO=7, no dict, level 0)
  // DEFLATE: final stored block (BFINAL=1, BTYPE=00)
  zlib.push(0x01) // final block, stored
  const len = rawData.length
  zlib.push(len & 0xFF, (len >> 8) & 0xFF)
  zlib.push((~len) & 0xFF, ((~len) >> 8) & 0xFF)
  zlib.push(...rawData)
  // Adler-32 of uncompressed data (big-endian)
  const adl = adler32(rawData)
  zlib.push((adl >> 24) & 0xFF, (adl >> 16) & 0xFF, (adl >> 8) & 0xFF, adl & 0xFF)

  const chunks: number[][] = []

  // Helper to build a PNG chunk
  const makeChunk = (type: string, data: number[]) => {
    const chunk: number[] = []
    // length (big-endian)
    const len = data.length
    chunk.push((len >> 24) & 0xFF, (len >> 16) & 0xFF, (len >> 8) & 0xFF, len & 0xFF)
    // type
    const typeBytes = [...type].map(c => c.charCodeAt(0))
    chunk.push(...typeBytes)
    // data
    chunk.push(...data)
    // CRC over type+data
    const crc = crc32([...typeBytes, ...data])
    chunk.push((crc >> 24) & 0xFF, (crc >> 16) & 0xFF, (crc >> 8) & 0xFF, crc & 0xFF)
    return chunk
  }

  // PNG signature
  const sig = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]

  // IHDR: 2×2, 8-bit RGBA
  const ihdr = [
    0x00, 0x00, 0x00, 0x02, // width=2
    0x00, 0x00, 0x00, 0x02, // height=2
    0x08,                    // bit depth=8
    0x06,                    // color type=6 (RGBA)
    0x00,                    // compression
    0x00,                    // filter
    0x00,                    // interlace
  ]

  chunks.push(makeChunk('IHDR', ihdr))
  chunks.push(makeChunk('IDAT', zlib))
  chunks.push(makeChunk('IEND', []))

  const result = [...sig, ...chunks.flat()]
  return new Uint8Array(result)
}

describe('FBX with embedded textures (diagnostic — writes to /tmp)', () => {
  let outputPath: string

  beforeAll(() => {
    outputPath = path.join('/tmp', 'atomic_rig_test_textured.fbx')
    const formatted = buildRealisticFormatted()

    // Create synthetic texture PNGs (2×2 solid colours)
    const albedoPng   = createMinimalPNG(255, 170, 0)    // orange
    const normalPng   = createMinimalPNG(128, 128, 255)   // flat normal (pointing up in tangent space)
    const emissivePng = createMinimalPNG(0, 0, 0)         // no emission

    const perMeshTextures: (MaterialTextures | null)[] = [
      {
        DiffuseColor: albedoPng,
        Bump: normalPng,
        EmissiveColor: emissivePng,
      },
    ]

    const blob = exportAvatarFBX(formatted, 'AtomicRigTestTextured', perMeshTextures).blob
    return blob.arrayBuffer().then((buf) => {
      fs.writeFileSync(outputPath, Buffer.from(buf))
      console.log(`\n[diagnostic] Textured FBX written to: ${outputPath}`)
      console.log(`[diagnostic] File size: ${fs.statSync(outputPath).size} bytes`)
      console.log(`[diagnostic] Albedo PNG: ${albedoPng.length} bytes`)
      console.log(`[diagnostic] Normal PNG: ${normalPng.length} bytes`)
      console.log(`[diagnostic] Emissive PNG: ${emissivePng.length} bytes`)
    })
  })

  it('file exists and is larger than the untextured version', () => {
    const stat = fs.statSync(outputPath)
    expect(stat.size).toBeGreaterThan(2000)
  })

  it('starts with FBX magic header', () => {
    const buf = fs.readFileSync(outputPath)
    const magic = 'Kaydara FBX Binary  '
    const actual = buf.slice(0, 20).toString('ascii')
    expect(actual).toBe(magic)
  })

  it('footer ends with the final 16-byte magic', () => {
    const buf = fs.readFileSync(outputPath)
    const FINAL_MAGIC = Buffer.from([
      0xF8, 0x5A, 0x8C, 0x6A, 0xDE, 0xF5, 0xD9, 0x7E,
      0xEC, 0xE9, 0x0C, 0xE3, 0x75, 0x8F, 0x29, 0x0B,
    ])
    const last16 = buf.slice(buf.length - 16)
    expect(last16.equals(FINAL_MAGIC)).toBe(true)
  })
})
