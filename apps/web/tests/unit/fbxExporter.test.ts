/**
 * Unit Tests — FBX Binary Exporter
 *
 * Validates that exportAvatarFBX() produces a structurally valid FBX 7.4
 * binary file that Unity can import without "File is corrupted" errors.
 *
 * Strategy:
 *   1. Build synthetic ExportComponent[] using real THREE.js objects
 *   2. Call exportAvatarFBX() and get the Blob bytes
 *   3. Parse the binary with a minimal FBX reader and validate every invariant
 *      Unity's importer requires: header, node offsets, null sentinels,
 *      required sections, property types, array encoding.
 */

import { describe, it, expect, beforeAll } from 'vitest'
import * as THREE from 'three'
import { exportAvatarFBX, type MaterialTextures } from '@/lib/fbxExporter'
import { rigidSkinParentedMeshes } from '@/lib/exportFormatter'
import type { ExportComponent, FormatterMeta } from '@/lib/exportFormatter'

// ---------------------------------------------------------------------------
// Minimal FBX binary parser
// ---------------------------------------------------------------------------

interface FBXProp {
  type: string // single char: I L D C S R d f i l b
  // For scalars: number | boolean | string
  // For arrays ('d','i'): number[]
  // For raw ('R'): Uint8Array
  // For strings with \x00\x01 separators we keep raw bytes for testing
  value: unknown
}

interface FBXNode {
  name: string
  props: FBXProp[]
  children: FBXNode[]
  startOffset: number
  endOffset: number
}

/** Tiny DataView-based reader that tracks a read cursor. */
class Reader {
  pos = 0
  private dv: DataView

  constructor(readonly buf: Uint8Array) {
    this.dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  }

  u8()  { return this.buf[this.pos++] }
  u32() { const v = this.dv.getUint32(this.pos, true); this.pos += 4; return v }
  i32() { const v = this.dv.getInt32(this.pos, true);  this.pos += 4; return v }
  f64() { const v = this.dv.getFloat64(this.pos, true); this.pos += 8; return v }
  i64() { // FBX i64 encoded as lo+hi u32
    const lo = this.u32()
    const hi = this.u32()
    return lo + hi * 0x100000000
  }
  bytes(n: number): Uint8Array { const v = this.buf.slice(this.pos, this.pos + n); this.pos += n; return v }
  str(n: number): string { return String.fromCharCode(...this.bytes(n)) }
  peek32(): number { return this.dv.getUint32(this.pos, true) }
  seek(n: number) { this.pos = n }
}

function readProp(r: Reader): FBXProp {
  const type = String.fromCharCode(r.u8())
  switch (type) {
    case 'I': return { type, value: r.i32() }
    case 'L': return { type, value: r.i64() }
    case 'D': return { type, value: r.f64() }
    case 'F': return { type, value: r.dv?.getFloat32(r.pos, true) ?? 0 } // not used in v1
    case 'C': return { type, value: r.u8() !== 0 }
    case 'S': { const len = r.u32(); return { type, value: r.bytes(len) } } // keep raw for name tests
    case 'R': { const len = r.u32(); return { type, value: r.bytes(len) } }
    case 'd': case 'f': case 'i': case 'l': {
      const count    = r.u32()
      const encoding = r.u32()
      const compLen  = r.u32()
      if (encoding === 0) {
        const arr: number[] = []
        for (let j = 0; j < count; j++) {
          arr.push(type === 'd' ? r.f64() : type === 'i' ? r.i32() : (r.pos += 8, 0))
        }
        return { type, value: arr }
      } else {
        // compressed — skip
        r.seek(r.pos + compLen)
        return { type, value: [] }
      }
    }
    default:
      throw new Error(`Unknown FBX property type: '${type}' (0x${type.charCodeAt(0).toString(16)})`)
  }
}

function readNode(r: Reader): FBXNode | null {
  const startOffset = r.pos
  const endOffset   = r.u32()
  if (endOffset === 0) return null  // null sentinel

  const numProps    = r.u32()
  const propListLen = r.u32()
  const nameLen     = r.u8()
  const name        = r.str(nameLen)

  const propsEnd = r.pos + propListLen
  const props: FBXProp[] = []
  for (let i = 0; i < numProps; i++) {
    props.push(readProp(r))
  }
  r.seek(propsEnd)  // advance past props (handles unknown types)

  const children: FBXNode[] = []
  // If there are children, the next 13 bytes before endOffset are the null sentinel
  while (r.pos < endOffset - 13) {
    if (r.peek32() === 0) break
    const child = readNode(r)
    if (!child) break
    children.push(child)
    r.seek(child.endOffset)
  }

  r.seek(endOffset)  // jump to end (skips null sentinel if present)
  return { name, props, children, startOffset, endOffset }
}

interface ParsedFBX {
  version: number
  nodes: FBXNode[]
  headerErrors: string[]
}

function parseFBX(bytes: Uint8Array): ParsedFBX {
  const r = new Reader(bytes)
  const headerErrors: string[] = []

  const MAGIC = 'Kaydara FBX Binary  '
  const magic = r.str(20)
  if (magic !== MAGIC) headerErrors.push(`Bad magic: "${magic}"`)

  const b20 = r.u8(), b21 = r.u8(), b22 = r.u8()
  if (b20 !== 0x00 || b21 !== 0x1A || b22 !== 0x00) {
    headerErrors.push(`Bad magic suffix: [${b20},${b21},${b22}]`)
  }

  const version = r.u32()

  const nodes: FBXNode[] = []
  while (r.pos < bytes.length - 13) {
    if (r.peek32() === 0) break
    const node = readNode(r)
    if (!node) break
    nodes.push(node)
    r.seek(node.endOffset)
  }

  return { version, nodes, headerErrors }
}

// ---------------------------------------------------------------------------
// Helpers: walk / find nodes
// ---------------------------------------------------------------------------

function allDescendants(nodes: FBXNode[]): FBXNode[] {
  return nodes.flatMap(n => [n, ...allDescendants(n.children)])
}

function findChild(node: FBXNode, name: string): FBXNode | undefined {
  return node.children.find(c => c.name === name)
}

function findTop(nodes: FBXNode[], name: string): FBXNode | undefined {
  return nodes.find(n => n.name === name)
}

/** Decode an FBX 'S' prop that may contain \x00\x01 separator. */
function decodeStr(prop: FBXProp): string {
  const bytes = prop.value as Uint8Array
  return String.fromCharCode(...bytes)
}

// ---------------------------------------------------------------------------
// Synthetic ExportComponent[] factory
// ---------------------------------------------------------------------------

/**
 * Builds a minimal 2-bone skeleton + 1 bit mesh so all FBX sections
 * (bones, geometry, skinning, connections) are exercised.
 */
function buildMinimalFormatted(): ExportComponent[] {
  // ---- Bones ----
  const hips = new THREE.Bone()
  hips.name = 'Hips'
  hips.position.set(0, 1, 0)

  const spine = new THREE.Bone()
  spine.name = 'Spine'
  spine.position.set(0, 0.1, 0)
  hips.add(spine)

  const bones = [hips, spine]

  // ---- Skeleton ----
  // Propagate world matrices through the hierarchy BEFORE computing boneInverses.
  // hips has no parent → matrixWorld = matrix = T(0,1,0).
  // spine is a child of hips → matrixWorld = T(0,1,0) × T(0,0.1,0) = T(0,1.1,0).
  // Without this call, matrixWorld defaults to identity and boneInverses are all
  // identity, making BindPose say every bone is at origin — inconsistent with
  // their Lcl Translation values in the FBX hierarchy.
  hips.updateMatrixWorld(true)
  const boneInverses = bones.map((b) => new THREE.Matrix4().copy(b.matrixWorld).invert())
  const skeleton = new THREE.Skeleton(bones, boneInverses)

  // ---- Carrier SkinnedMesh (id = 'skeleton') ----
  // 4 verts, 2 triangles; weights split across both bones.
  const carrierGeo = new THREE.BufferGeometry()
  // prettier-ignore
  carrierGeo.setAttribute('position',   new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0, 1,1,0], 3))
  // prettier-ignore
  carrierGeo.setAttribute('normal',     new THREE.Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1, 0,0,1], 3))
  // prettier-ignore
  carrierGeo.setAttribute('uv',         new THREE.Float32BufferAttribute([0,0, 1,0, 0,1, 1,1], 2))
  // prettier-ignore
  carrierGeo.setAttribute('skinIndex',  new THREE.Uint16BufferAttribute([0,0,0,0, 0,0,0,0, 1,0,0,0, 1,0,0,0], 4))
  // prettier-ignore
  carrierGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0], 4))
  carrierGeo.setIndex([0, 1, 2, 1, 3, 2])

  const carrier = new THREE.SkinnedMesh(
    carrierGeo,
    new THREE.MeshStandardMaterial({ color: 0x888888 }),
  )
  carrier.bind(skeleton, new THREE.Matrix4())

  // ---- Bit SkinnedMesh ----
  const bitGeo = new THREE.BufferGeometry()
  // prettier-ignore
  bitGeo.setAttribute('position',   new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0.5,1,0], 3))
  // prettier-ignore
  bitGeo.setAttribute('normal',     new THREE.Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1], 3))
  // prettier-ignore
  bitGeo.setAttribute('uv',         new THREE.Float32BufferAttribute([0,0, 1,0, 0.5,1], 2))
  // prettier-ignore
  bitGeo.setAttribute('skinIndex',  new THREE.Uint16BufferAttribute([0,0,0,0, 0,0,0,0, 0,0,0,0], 4))
  // prettier-ignore
  bitGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4))
  bitGeo.setIndex([0, 1, 2])

  const bit = new THREE.SkinnedMesh(
    bitGeo,
    new THREE.MeshStandardMaterial({ color: 0xffff00 }),
  )
  bit.bind(skeleton, new THREE.Matrix4())
  bit.name = 'YellowArmorTorso'

  return [
    { id: 'skeleton', boneName: null, mesh: carrier, originalName: 'skeleton' },
    { id: 'bit-001',  boneName: 'Hips', mesh: bit, originalName: 'YellowArmorTorso' },
  ]
}

// ---------------------------------------------------------------------------
// Shared test state
// ---------------------------------------------------------------------------

let fbxBytes: Uint8Array
let parsed: ParsedFBX

beforeAll(async () => {
  const formatted = buildMinimalFormatted()
  const blob = exportAvatarFBX(formatted, 'TestAvatar').blob
  const buffer = await blob.arrayBuffer()
  fbxBytes = new Uint8Array(buffer)
  parsed = parseFBX(fbxBytes)
})

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('FBX binary header', () => {
  it('has the correct FBX magic bytes', () => {
    const magic = 'Kaydara FBX Binary  '
    for (let i = 0; i < 20; i++) {
      expect(fbxBytes[i]).toBe(magic.charCodeAt(i))
    }
    expect(fbxBytes[20]).toBe(0x00)
    expect(fbxBytes[21]).toBe(0x1A)
    expect(fbxBytes[22]).toBe(0x00)
  })

  it('writes version 7400 as little-endian uint32', () => {
    const view = new DataView(fbxBytes.buffer, fbxBytes.byteOffset)
    expect(view.getUint32(23, true)).toBe(7400)
  })

  it('produces no header parse errors', () => {
    expect(parsed.headerErrors).toHaveLength(0)
  })
})

describe('FBX node structure', () => {
  it('parses without throwing', () => {
    expect(parsed.nodes.length).toBeGreaterThan(0)
  })

  it('every node endOffset is within file bounds', () => {
    const all = allDescendants(parsed.nodes)
    for (const node of all) {
      expect(node.endOffset).toBeLessThanOrEqual(fbxBytes.length)
      expect(node.endOffset).toBeGreaterThan(node.startOffset)
    }
  })

  it('every parent node endOffset comes after all its children endOffsets', () => {
    function checkChildren(node: FBXNode): void {
      for (const child of node.children) {
        expect(child.endOffset).toBeLessThanOrEqual(node.endOffset)
        checkChildren(child)
      }
    }
    for (const node of parsed.nodes) checkChildren(node)
  })

  it('has all required top-level sections', () => {
    const topNames = parsed.nodes.map(n => n.name)
    for (const required of [
      'FBXHeaderExtension',
      'FileId',
      'CreationTime',
      'Creator',
      'GlobalSettings',
      'Documents',
      'References',
      'Definitions',
      'Objects',
      'Connections',
      'Takes',
    ]) {
      expect(topNames, `missing top-level section "${required}"`).toContain(required)
    }
  })
})

describe('FBXHeaderExtension', () => {
  it('contains FBXVersion = 7400', () => {
    const ext = findTop(parsed.nodes, 'FBXHeaderExtension')!
    const ver = findChild(ext, 'FBXVersion')!
    expect(ver.props[0].value).toBe(7400)
  })

  it('contains Creator string', () => {
    const ext = findTop(parsed.nodes, 'FBXHeaderExtension')!
    const creator = findChild(ext, 'Creator')!
    const str = decodeStr(creator.props[0])
    expect(str).toContain('Atomic Rig')
  })
})

describe('GlobalSettings', () => {
  it('declares Y-up axis (UpAxis = 1)', () => {
    const gs = findTop(parsed.nodes, 'GlobalSettings')!
    const p70 = findChild(gs, 'Properties70')!
    const upAxis = p70.children.find(c =>
      c.name === 'P' && decodeStr(c.props[0]) === 'UpAxis',
    )
    expect(upAxis).toBeDefined()
    expect(upAxis!.props[4].value).toBe(1)
  })

  it('UnitScaleFactor = 1 (cm units) so Unity applies ÷100 uniformly to bones AND vertices', () => {
    // All position data (bone Lcl Translations, vertex positions, BindPose/TransformLink
    // matrices) is written in centimetres (source-metres × 100).
    //
    // UnitScaleFactor=1 means 1 FBX unit = 1 cm. Unity (with "Use File Scale" ON)
    // divides everything by 100 uniformly — bones and mesh vertices stay in sync.
    // With the previous UnitScaleFactor=100 (metres), Unity occasionally applied its
    // cm→m conversion only to bone transforms but not mesh vertices, causing the
    // "exploding mesh" artifact on SkinnedMesh import.
    //
    // Blender also handles this correctly: it reads UnitScaleFactor=1 and imports
    // with an armature scale of 0.01, so real-world proportions are identical.
    const gs = findTop(parsed.nodes, 'GlobalSettings')!
    const p70 = findChild(gs, 'Properties70')!
    const usf = p70.children.find(c =>
      c.name === 'P' && decodeStr(c.props[0]) === 'UnitScaleFactor',
    )!
    expect(usf, 'UnitScaleFactor must be present in GlobalSettings').toBeDefined()
    expect(usf.props[4].value, 'UnitScaleFactor must be 1 (cm units)').toBe(1)
  })
})

describe('Documents', () => {
  it('has Count = 1', () => {
    const docs = findTop(parsed.nodes, 'Documents')!
    const count = findChild(docs, 'Count')!
    expect(count.props[0].value).toBe(1)
  })

  it('Document node contains RootNode child with id 0', () => {
    const docs = findTop(parsed.nodes, 'Documents')!
    const doc = findChild(docs, 'Document')!
    const rootNode = findChild(doc, 'RootNode')!
    expect(rootNode.props[0].value).toBe(0)
  })
})

describe('Objects section', () => {
  let objects: FBXNode

  beforeAll(() => {
    objects = findTop(parsed.nodes, 'Objects')!
  })

  it('exists', () => {
    expect(objects).toBeDefined()
  })

  it('contains an Armature Null model', () => {
    const nullModels = objects.children.filter(
      n => n.name === 'Model' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'Null',
    )
    expect(nullModels.length).toBeGreaterThanOrEqual(1)
    // Check the name contains 'Armature'
    const armature = nullModels.find(m => decodeStr(m.props[1]).includes('Armature'))
    expect(armature).toBeDefined()
  })

  it('contains LimbNode models for each bone', () => {
    const limbNodes = objects.children.filter(
      n => n.name === 'Model' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'LimbNode',
    )
    // We have 2 bones (Hips + Spine)
    expect(limbNodes.length).toBe(2)
    const boneNames = limbNodes.map(n => decodeStr(n.props[1]))
    expect(boneNames.some(s => s.includes('Hips'))).toBe(true)
    expect(boneNames.some(s => s.includes('Spine'))).toBe(true)
  })

  it('contains a Geometry Mesh node for each bit mesh', () => {
    const geos = objects.children.filter(
      n => n.name === 'Geometry' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'Mesh',
    )
    // One bit mesh
    expect(geos.length).toBe(1)
  })

  it('contains a Material node for each bit mesh', () => {
    const mats = objects.children.filter(n => n.name === 'Material')
    expect(mats.length).toBe(1)
  })

  it('contains a Skin Deformer for each bit mesh', () => {
    const skins = objects.children.filter(
      n => n.name === 'Deformer' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'Skin',
    )
    expect(skins.length).toBe(1)
  })

  it('contains Cluster SubDeformers for each bone-mesh pair', () => {
    const clusters = objects.children.filter(
      n => n.name === 'Deformer' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'Cluster',
    )
    // 1 bit mesh, 2 bones (one per cluster that has verts)
    expect(clusters.length).toBeGreaterThanOrEqual(1)
  })

  it('each LimbNode has LclTranslation property in Properties70', () => {
    const limbNodes = objects.children.filter(
      n => n.name === 'Model' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'LimbNode',
    )
    for (const bone of limbNodes) {
      const p70 = findChild(bone, 'Properties70')!
      expect(p70, `bone ${decodeStr(bone.props[1])} missing Properties70`).toBeDefined()
      const lcl = p70.children.find(
        c => c.name === 'P' && decodeStr(c.props[0]) === 'Lcl Translation',
      )
      expect(lcl, `bone ${decodeStr(bone.props[1])} missing Lcl Translation`).toBeDefined()
    }
  })
})

describe('Geometry encoding', () => {
  let geo: FBXNode

  beforeAll(() => {
    const objects = findTop(parsed.nodes, 'Objects')!
    geo = objects.children.find(
      n => n.name === 'Geometry' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'Mesh',
    )!
  })

  it('has Vertices node with float64 array', () => {
    const verts = findChild(geo, 'Vertices')!
    expect(verts).toBeDefined()
    expect(verts.props[0].type).toBe('d')
    const arr = verts.props[0].value as number[]
    expect(arr.length).toBe(9) // 3 verts × 3 components
    expect(arr.length % 3).toBe(0)
  })

  it('has PolygonVertexIndex with correct triangle encoding', () => {
    const pvi = findChild(geo, 'PolygonVertexIndex')!
    expect(pvi).toBeDefined()
    expect(pvi.props[0].type).toBe('i')
    const arr = pvi.props[0].value as number[]
    // Each triangle: 3 indices, last is bitwise-NOT (negative)
    expect(arr.length % 3).toBe(0)
    // Every 3rd index (last of each tri) must be negative
    for (let t = 0; t < arr.length / 3; t++) {
      expect(arr[t * 3 + 2]).toBeLessThan(0)
      // The original index is ~arr[t*3+2]
      const origIdx = ~arr[t * 3 + 2]
      expect(origIdx).toBeGreaterThanOrEqual(0)
    }
    // First two indices of each tri must be non-negative
    for (let t = 0; t < arr.length / 3; t++) {
      expect(arr[t * 3]).toBeGreaterThanOrEqual(0)
      expect(arr[t * 3 + 1]).toBeGreaterThanOrEqual(0)
    }
  })

  it('has LayerElementNormal with ByPolygonVertex mapping', () => {
    const normals = findChild(geo, 'LayerElementNormal')!
    expect(normals).toBeDefined()
    const mapping = findChild(normals, 'MappingInformationType')!
    expect(decodeStr(mapping.props[0])).toBe('ByPolygonVertex')
    const refInfo = findChild(normals, 'ReferenceInformationType')!
    expect(decodeStr(refInfo.props[0])).toBe('IndexToDirect')
    const normData = findChild(normals, 'Normals')!
    const arr = normData.props[0].value as number[]
    expect(arr.length % 3).toBe(0)
    // Should have same vertex count as position (normals per control point)
    const verts = findChild(geo, 'Vertices')!
    const vertArr = verts.props[0].value as number[]
    expect(arr.length).toBe(vertArr.length)
    // NormalsIndex should exist and reference face vertices
    const normIdx = findChild(normals, 'NormalsIndex')!
    expect(normIdx).toBeDefined()
  })

  it('has LayerElementUV with ByPolygonVertex mapping', () => {
    const uvLayer = findChild(geo, 'LayerElementUV')!
    expect(uvLayer).toBeDefined()
    const mapping = findChild(uvLayer, 'MappingInformationType')!
    expect(decodeStr(mapping.props[0])).toBe('ByPolygonVertex')
    const refInfo = findChild(uvLayer, 'ReferenceInformationType')!
    expect(decodeStr(refInfo.props[0])).toBe('IndexToDirect')
    const uvData = findChild(uvLayer, 'UV')!
    const arr = uvData.props[0].value as number[]
    expect(arr.length % 2).toBe(0)
    // UV count = vertexCount × 2
    const verts = findChild(geo, 'Vertices')!
    const vertArr = verts.props[0].value as number[]
    expect(arr.length).toBe((vertArr.length / 3) * 2)
    // UVIndex should exist and reference face vertices
    const uvIdx = findChild(uvLayer, 'UVIndex')!
    expect(uvIdx).toBeDefined()
  })

  it('has LayerElementMaterial with AllSame mapping', () => {
    const matLayer = findChild(geo, 'LayerElementMaterial')!
    expect(matLayer).toBeDefined()
    const mapping = findChild(matLayer, 'MappingInformationType')!
    expect(decodeStr(mapping.props[0])).toBe('AllSame')
  })
})

describe('Skin cluster data', () => {
  it('each Cluster has equal-length Indexes and Weights arrays', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const clusters = objects.children.filter(
      n => n.name === 'Deformer' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'Cluster',
    )
    for (const cluster of clusters) {
      const indexes = findChild(cluster, 'Indexes')!
      const weights = findChild(cluster, 'Weights')!
      expect(indexes).toBeDefined()
      expect(weights).toBeDefined()
      const idxArr = indexes.props[0].value as number[]
      const wtArr  = weights.props[0].value as number[]
      expect(idxArr.length).toBe(wtArr.length)
    }
  })

  it('each Cluster has a 16-element Transform matrix', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const clusters = objects.children.filter(
      n => n.name === 'Deformer' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'Cluster',
    )
    for (const cluster of clusters) {
      const xform = findChild(cluster, 'Transform')!
      expect(xform).toBeDefined()
      const arr = xform.props[0].value as number[]
      expect(arr.length).toBe(16)
    }
  })

  it('each Cluster has a 16-element TransformLink matrix', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const clusters = objects.children.filter(
      n => n.name === 'Deformer' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'Cluster',
    )
    for (const cluster of clusters) {
      const xlink = findChild(cluster, 'TransformLink')!
      expect(xlink).toBeDefined()
      const arr = xlink.props[0].value as number[]
      expect(arr.length).toBe(16)
    }
  })

  it('cluster vertex indices are all non-negative', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const clusters = objects.children.filter(
      n => n.name === 'Deformer' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'Cluster',
    )
    for (const cluster of clusters) {
      const indexes = findChild(cluster, 'Indexes')
      if (!indexes) continue
      const idxArr = indexes.props[0].value as number[]
      for (const idx of idxArr) {
        expect(idx).toBeGreaterThanOrEqual(0)
      }
    }
  })
})

describe('Connections section', () => {
  let connections: FBXNode[]

  beforeAll(() => {
    const conns = findTop(parsed.nodes, 'Connections')!
    connections = conns.children
  })

  it('has at least one connection', () => {
    expect(connections.length).toBeGreaterThan(0)
  })

  it('all connections are OO or OP type with valid int64 IDs', () => {
    for (const c of connections) {
      expect(c.name).toBe('C')
      expect(c.props.length).toBeGreaterThanOrEqual(3)
      const typeProp = decodeStr(c.props[0])
      expect(['OO', 'OP']).toContain(typeProp)
      // src and dst are int64 (type 'L')
      expect(c.props[1].type).toBe('L')
      expect(c.props[2].type).toBe('L')
      // IDs must be non-negative
      expect(c.props[1].value as number).toBeGreaterThanOrEqual(0)
      expect(c.props[2].value as number).toBeGreaterThanOrEqual(0)
      // OP connections must have a 4th string property (property name)
      if (typeProp === 'OP') {
        expect(c.props.length).toBeGreaterThanOrEqual(4)
        expect(c.props[3].type).toBe('S')
      }
    }
  })

  it('scene root (id 0) appears as a connection destination', () => {
    const toRoot = connections.filter(c => (c.props[2].value as number) === 0)
    expect(toRoot.length).toBeGreaterThan(0)
  })

  it('all referenced IDs in connections also appear as Object IDs', () => {
    // Collect all IDs from Objects section
    const objects = findTop(parsed.nodes, 'Objects')!
    const objIds = new Set<number>(
      objects.children.map(n => n.props[0].value as number),
    )
    objIds.add(0) // scene root

    for (const c of connections) {
      const srcId = c.props[1].value as number
      const dstId = c.props[2].value as number
      expect(objIds.has(srcId), `connection src ID ${srcId} not found in Objects`).toBe(true)
      expect(objIds.has(dstId), `connection dst ID ${dstId} not found in Objects`).toBe(true)
    }
  })
})

describe('Property type codes', () => {
  it('all Lcl Translation / Lcl Rotation / Lcl Scaling use type D (float64) for values', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const allProps = allDescendants(objects.children)
      .filter(n => n.name === 'P')

    const transformProps = allProps.filter(p => {
      const name = decodeStr(p.props[0])
      return name === 'Lcl Translation' || name === 'Lcl Rotation' || name === 'Lcl Scaling'
    })

    expect(transformProps.length).toBeGreaterThan(0)
    for (const p of transformProps) {
      // Props 4, 5, 6 are the x, y, z float64 values
      for (const valProp of p.props.slice(4)) {
        expect(valProp.type, `${decodeStr(p.props[0])} value should be D`).toBe('D')
      }
    }
  })

  it('Geometry Vertices use float64 array (type d)', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const geo = objects.children.find(n => n.name === 'Geometry')!
    const verts = findChild(geo, 'Vertices')!
    expect(verts.props[0].type).toBe('d')
  })

  it('PolygonVertexIndex uses int32 array (type i)', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const geo = objects.children.find(n => n.name === 'Geometry')!
    const pvi = findChild(geo, 'PolygonVertexIndex')!
    expect(pvi.props[0].type).toBe('i')
  })
})

describe('FBX object name format', () => {
  it('all Object nodes have names with \\x00\\x01 separator in prop[1]', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    for (const obj of objects.children) {
      const nameProp = obj.props[1]
      expect(nameProp).toBeDefined()
      expect(nameProp.type).toBe('S')
      const bytes = nameProp.value as Uint8Array
      // Must contain 0x00, 0x01 separator
      let hasSep = false
      for (let i = 0; i < bytes.length - 1; i++) {
        if (bytes[i] === 0x00 && bytes[i + 1] === 0x01) { hasSep = true; break }
      }
      expect(hasSep, `Object "${obj.name}" prop[1] "${decodeStr(nameProp)}" missing \\x00\\x01 separator`).toBe(true)
    }
  })

  it('Model objects use "Model" as the class in their name (not the subtype)', () => {
    // The FBX spec requires that the \x00\x01-separated class portion matches the
    // top-level node type (Model / Geometry / Deformer / …), not the subtype.
    // Blender's importer does elem_name_ensure_class(elem, b"Model") on each Model
    // node — using "LimbNode" or "Mesh" here causes an AssertionError.
    const objects = findTop(parsed.nodes, 'Objects')!
    const modelNodes = objects.children.filter(n => n.name === 'Model')
    for (const m of modelNodes) {
      const raw = m.props[1].value as Uint8Array
      const sep = raw.indexOf(0x00)
      const cls = String.fromCharCode(...raw.slice(sep + 2))
      expect(cls, `Model node "${decodeStr(m.props[1])}" should have class "Model"`).toBe('Model')
    }
  })

  it('Deformer objects use "Deformer" as the class in their name (not "SubDeformer")', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const deformers = objects.children.filter(n => n.name === 'Deformer')
    for (const d of deformers) {
      const raw = d.props[1].value as Uint8Array
      const sep = raw.indexOf(0x00)
      const cls = String.fromCharCode(...raw.slice(sep + 2))
      expect(cls, `Deformer node "${decodeStr(d.props[1])}" should have class "Deformer"`).toBe('Deformer')
    }
  })
})

describe('Material nodes', () => {
  it('has empty sub-class string (class is in the name, matching Blender convention)', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const mat = objects.children.find(n => n.name === 'Material')!
    // Third property of the Material node record is the sub-class string.
    // Blender leaves this empty — the shading model is in Properties70.
    expect(decodeStr(mat.props[2])).toBe('')
  })

  it('uses Phong shading model (capitalised, matching Blender/Maya convention)', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const mat = objects.children.find(n => n.name === 'Material')!
    const shading = findChild(mat, 'ShadingModel')!
    expect(decodeStr(shading.props[0])).toBe('Phong')
  })

  it('has DiffuseColor property with 3 float64 values in [0,1]', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const mat = objects.children.find(n => n.name === 'Material')!
    const p70 = findChild(mat, 'Properties70')!
    const diffuse = p70.children.find(
      c => c.name === 'P' && decodeStr(c.props[0]) === 'DiffuseColor',
    )
    expect(diffuse).toBeDefined()
    for (const valProp of diffuse!.props.slice(4)) {
      const v = valProp.value as number
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })

  it('has Shininess derived from roughness (round-trips with Unity sqrt(s*0.01))', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const mat = objects.children.find(n => n.name === 'Material')!
    const p70 = findChild(mat, 'Properties70')!
    const shininess = p70.children.find(
      c => c.name === 'P' && decodeStr(c.props[0]) === 'Shininess',
    )!
    expect(shininess).toBeDefined()
    // Value should be non-negative (derived from roughness)
    expect(shininess.props[4].value as number).toBeGreaterThanOrEqual(0)
    expect(shininess.props[4].value as number).toBeLessThanOrEqual(100)
  })

  it('has EmissiveColor and EmissiveFactor properties', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const mat = objects.children.find(n => n.name === 'Material')!
    const p70 = findChild(mat, 'Properties70')!
    const emColor = p70.children.find(
      c => c.name === 'P' && decodeStr(c.props[0]) === 'EmissiveColor',
    )
    const emFactor = p70.children.find(
      c => c.name === 'P' && decodeStr(c.props[0]) === 'EmissiveFactor',
    )
    expect(emColor).toBeDefined()
    expect(emFactor).toBeDefined()
  })

  it('has Opacity and TransparencyFactor properties', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const mat = objects.children.find(n => n.name === 'Material')!
    const p70 = findChild(mat, 'Properties70')!
    const opacity = p70.children.find(
      c => c.name === 'P' && decodeStr(c.props[0]) === 'Opacity',
    )
    const tf = p70.children.find(
      c => c.name === 'P' && decodeStr(c.props[0]) === 'TransparencyFactor',
    )
    expect(opacity).toBeDefined()
    expect(tf).toBeDefined()
    // Opacity + TransparencyFactor should sum to 1
    const o = opacity!.props[4].value as number
    const t = tf!.props[4].value as number
    expect(o + t).toBeCloseTo(1.0)
  })

  it('has ReflectionFactor for metalness', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const mat = objects.children.find(n => n.name === 'Material')!
    const p70 = findChild(mat, 'Properties70')!
    const rf = p70.children.find(
      c => c.name === 'P' && decodeStr(c.props[0]) === 'ReflectionFactor',
    )
    expect(rf).toBeDefined()
    const v = rf!.props[4].value as number
    expect(v).toBeGreaterThanOrEqual(0)
    expect(v).toBeLessThanOrEqual(1)
  })
})

describe('NodeAttribute nodes', () => {
  it('contains a NodeAttribute LimbNode for each bone', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const attrs = objects.children.filter(
      n => n.name === 'NodeAttribute' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'LimbNode',
    )
    expect(attrs.length).toBe(2) // Hips + Spine
  })

  it('each NodeAttribute has TypeFlags = "Skeleton"', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const attrs = objects.children.filter(n => n.name === 'NodeAttribute')
    for (const attr of attrs) {
      const flags = findChild(attr, 'TypeFlags')!
      expect(decodeStr(flags.props[0])).toBe('Skeleton')
    }
  })

  it('each NodeAttribute is connected to its bone model (OO connection)', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const attrs = objects.children.filter(n => n.name === 'NodeAttribute')
    const bones = objects.children.filter(
      n => n.name === 'Model' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'LimbNode',
    )
    const conns = findTop(parsed.nodes, 'Connections')!
    const attrIds = new Set(attrs.map(a => a.props[0].value as number))
    const boneIds = new Set(bones.map(b => b.props[0].value as number))

    // Every nodeAttr id should appear as a src in Connections with a bone as dst
    for (const attrId of attrIds) {
      const conn = conns.children.find(c =>
        c.props[1].value === attrId && boneIds.has(c.props[2].value as number),
      )
      expect(conn, `NodeAttribute ${attrId} not connected to any bone`).toBeDefined()
    }
  })
})

describe('bool Properties70 encoding', () => {
  // FBX quirk: Properties70 entries with type "bool" must encode their value
  // as INT32 ('I'), not FBX bool ('C'). Blender's importer asserts this at
  // import_fbx.py line 270: assert(elem_prop.props_type[4] == data_types.INT32)
  it('RotationActive value is INT32 (I), not FBX bool (C)', () => {
    const objects = findTop(parsed.nodes, 'Objects')!
    const boneModel = objects.children.find(
      n => n.name === 'Model' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'LimbNode',
    )!
    const props70 = findChild(boneModel, 'Properties70')!
    const rotActive = props70.children.find(p =>
      p.name === 'P' && p.props[0]?.value instanceof Uint8Array &&
      decodeStr(p.props[0]) === 'RotationActive',
    )!
    expect(rotActive, 'RotationActive P node must exist on bone model').toBeDefined()
    // props[4] is the value — must be type 'I' (INT32), not 'C' (bool)
    expect(rotActive.props[4].type, 'RotationActive must be encoded as INT32').toBe('I')
  })
})

describe('BindPose section', () => {
  let pose: FBXNode

  beforeAll(() => {
    const objects = findTop(parsed.nodes, 'Objects')!
    pose = objects.children.find(
      n => n.name === 'Pose' && n.props[2]?.value instanceof Uint8Array &&
        decodeStr(n.props[2]) === 'BindPose',
    )!
  })

  it('exists in Objects section', () => {
    expect(pose).toBeDefined()
  })

  it('Type = "BindPose"', () => {
    const typeNode = findChild(pose, 'Type')!
    expect(decodeStr(typeNode.props[0])).toBe('BindPose')
  })

  it('NbPoseNodes = 1 (armature) + bone count + mesh count', () => {
    const nb = findChild(pose, 'NbPoseNodes')!
    // buildMinimalFormatted: armature(1) + Hips+Spine(2) + YellowArmorTorso mesh(1) = 4
    expect(nb.props[0].value).toBe(4)
  })

  it('actual PoseNode count matches NbPoseNodes', () => {
    const poseNodes = pose.children.filter(c => c.name === 'PoseNode')
    const nb = findChild(pose, 'NbPoseNodes')!
    expect(poseNodes.length).toBe(nb.props[0].value)
  })

  it('each PoseNode has Node (int64) and Matrix (16 floats)', () => {
    const poseNodes = pose.children.filter(c => c.name === 'PoseNode')
    for (const pn of poseNodes) {
      const nodeRef = findChild(pn, 'Node')!
      const matrix  = findChild(pn, 'Matrix')!
      expect(nodeRef.props[0].type).toBe('L')
      expect((matrix.props[0].value as number[]).length).toBe(16)
    }
  })
})

describe('Definitions count', () => {
  it('Definitions::Count equals sum of all ObjectType counts', () => {
    const defs = findTop(parsed.nodes, 'Definitions')!
    const count = findChild(defs, 'Count')!.props[0].value as number
    const objTypes = defs.children.filter(c => c.name === 'ObjectType')
    const sum = objTypes.reduce((s, ot) => {
      const cnt = findChild(ot, 'Count')?.props[0].value as number ?? 0
      return s + cnt
    }, 0)
    expect(count).toBe(sum)
  })
})

describe('FBX CRC workaround constants (FileId + CreationTime)', () => {
  it('FileId contains the Blender-compatible 16-byte constant', () => {
    const fileId = findTop(parsed.nodes, 'FileId')!
    expect(fileId).toBeDefined()
    expect(fileId.props[0].type).toBe('R')
    const bytes = fileId.props[0].value as Uint8Array
    expect(bytes.length).toBe(16)
    const expected = [0x28, 0xB3, 0x2A, 0xEB, 0xB6, 0x24, 0xCC, 0xC2,
                      0xBF, 0xC8, 0xB0, 0x2A, 0xA9, 0x2B, 0xFC, 0xF1]
    for (let i = 0; i < 16; i++) {
      expect(bytes[i]).toBe(expected[i])
    }
  })

  it('CreationTime is the fixed CRC-compatible timestamp', () => {
    const ct = findTop(parsed.nodes, 'CreationTime')!
    expect(decodeStr(ct.props[0])).toBe('1970-01-01 10:00:00:000')
  })
})

describe('File integrity', () => {
  it('file is non-trivially sized (sanity check)', () => {
    // Header + a few top-level nodes = at least a few KB
    expect(fbxBytes.length).toBeGreaterThan(1000)
  })

  it('top-level null sentinel is present before footer', () => {
    // After Takes (last top-level node), 13 zero bytes mark end of nodes
    const takes = findTop(parsed.nodes, 'Takes')!
    const afterTakes = takes.endOffset
    for (let i = 0; i < 13; i++) {
      expect(fbxBytes[afterTakes + i]).toBe(0)
    }
  })

  it('footer _FOOT_ID is present after null sentinel', () => {
    const FOOT_ID = [
      0xFA, 0xBC, 0xAB, 0x09, 0xD0, 0xC8, 0xD4, 0x66,
      0xB1, 0x76, 0xFB, 0x83, 0x1C, 0xF7, 0x26, 0x7E,
    ]
    const takes = findTop(parsed.nodes, 'Takes')!
    const footIdStart = takes.endOffset + 13 // right after null sentinel
    for (let i = 0; i < 16; i++) {
      expect(fbxBytes[footIdStart + i]).toBe(FOOT_ID[i])
    }
  })

  it('footer has 4 null bytes after _FOOT_ID, then alignment padding, then version 7400', () => {
    const takes = findTop(parsed.nodes, 'Takes')!
    const footIdStart = takes.endOffset + 13
    // 4 null bytes after FOOT_ID
    const nullsStart = footIdStart + 16
    for (let i = 0; i < 4; i++) {
      expect(fbxBytes[nullsStart + i]).toBe(0)
    }
    // Alignment padding: pad to next 16-byte boundary (1-16 bytes, never 0)
    const afterNulls = nullsStart + 4
    const padLen = ((afterNulls + 15) & ~15) - afterNulls || 16
    const versionOffset = afterNulls + padLen
    expect(versionOffset % 16).toBe(0)
    const view = new DataView(fbxBytes.buffer, fbxBytes.byteOffset)
    expect(view.getUint32(versionOffset, true)).toBe(7400)
  })

  it('footer ends with the final 16-byte magic', () => {
    const FINAL_MAGIC = [
      0xF8, 0x5A, 0x8C, 0x6A, 0xDE, 0xF5, 0xD9, 0x7E,
      0xEC, 0xE9, 0x0C, 0xE3, 0x75, 0x8F, 0x29, 0x0B,
    ]
    // Final magic is the last 16 bytes of the file
    const start = fbxBytes.length - 16
    for (let i = 0; i < 16; i++) {
      expect(fbxBytes[start + i]).toBe(FINAL_MAGIC[i])
    }
  })
})

// ---------------------------------------------------------------------------
// SkinnedMesh bit passthrough — regression test for empty FBX bug
//
// Bit GLBs sometimes export their geometry as SkinnedMesh (when the bit was
// originally rigged as part of a full character). The export pipeline must
// re-bind these to the shared avatar skeleton; previously they were silently
// dropped, producing a skeleton-only FBX.
// ---------------------------------------------------------------------------

describe('SkinnedMesh bit from bit GLB', () => {
  /** Shared setup: avatar skeleton + a SkinnedMesh bit bound to a different skeleton */
  function buildSkinnedBitScene() {
    const hips = new THREE.Bone()
    hips.name = 'Hips'
    hips.position.set(0, 1, 0)
    const avatarSkeleton = new THREE.Skeleton([hips], [new THREE.Matrix4()])
    const carrier = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
    carrier.bind(avatarSkeleton, new THREE.Matrix4())

    // Bit GLB: SkinnedMesh bound to the BIT's own skeleton (not the avatar's)
    const bitBone = new THREE.Bone()
    bitBone.name = 'Root'
    const bitSkeleton = new THREE.Skeleton([bitBone], [new THREE.Matrix4()])

    const bitGeo = new THREE.BufferGeometry()
    bitGeo.setAttribute('position',   new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0.5,1,0], 3))
    bitGeo.setAttribute('skinIndex',  new THREE.Uint16BufferAttribute([0,0,0,0, 0,0,0,0, 0,0,0,0], 4))
    bitGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4))
    bitGeo.setIndex([0, 1, 2])

    const bitMesh = new THREE.SkinnedMesh(bitGeo, new THREE.MeshStandardMaterial({ color: 0xffff00 }))
    bitMesh.name = 'ArmorChest'
    bitMesh.bind(bitSkeleton, new THREE.Matrix4())  // bound to BIT's skeleton, NOT the avatar's

    return { carrier, avatarSkeleton, bitMesh, hips }
  }

  it('rigidSkinParentedMeshes re-binds a SkinnedMesh bit to the shared avatar skeleton', () => {
    const { carrier, bitMesh } = buildSkinnedBitScene()
    const components: ExportComponent[] = [
      { id: 'skeleton', boneName: null, mesh: carrier, originalName: 'Skeleton' },
      { id: 'bit-001',  boneName: 'Hips', mesh: bitMesh, originalName: 'ArmorChest' },
    ]

    const meta: FormatterMeta = {
      estimatedTriangles: 0, estimatedBones: 0,
      skinnedMeshCount: 0, staticMeshCount: 0, materialCount: 0, warnings: [],
    }

    const result = components.map((comp) =>
      rigidSkinParentedMeshes.apply!(comp, {
        allComponents: components,
        meta,
        target: { id: 'test', label: 'Test', limits: { triangles: Infinity, bones: Infinity, skinnedMeshes: Infinity, materials: Infinity } },
        avatarName: 'Test',
        skeletonData: { bones: {}, boneNames: ['Hips'], rootBone: 'Hips', meshUrl: '', animations: [] },
        processing: { meshCombining: 'per-bit', decimation: { enabled: false, targetTriangles: 0 }, atlasing: { enabled: false, resolution: 1024 } },
      })
    )

    const bitResult = result.find((c) => c.id === 'bit-001')!
    const avatarSkeleton = (carrier as THREE.SkinnedMesh).skeleton
    expect((bitResult.mesh as THREE.SkinnedMesh).isSkinnedMesh, 'bit must become a SkinnedMesh').toBe(true)
    expect((bitResult.mesh as THREE.SkinnedMesh).skeleton, 'bit must be rebound to the avatar skeleton').toBe(avatarSkeleton)
  })

  it('exportAvatarFBX writes Geometry when bit mesh is a SkinnedMesh bound to a different skeleton', () => {
    const { carrier, bitMesh } = buildSkinnedBitScene()
    const formatted: ExportComponent[] = [
      { id: 'skeleton', boneName: null, mesh: carrier, originalName: 'Skeleton' },
      { id: 'bit-001', boneName: 'Hips', mesh: bitMesh, originalName: 'ArmorChest' },
    ]

    // Must NOT throw (bits are present)
    expect(() => exportAvatarFBX(formatted, 'YellowArmorBot')).not.toThrow()
  })

  it('exportAvatarFBX throws when meshComps is empty (skeleton-only — no bits)', () => {
    const hips = new THREE.Bone()
    hips.name = 'Hips'
    const skeleton = new THREE.Skeleton([hips], [new THREE.Matrix4()])
    const carrier = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
    carrier.bind(skeleton, new THREE.Matrix4())

    // Only skeleton, no bit components
    const formatted: ExportComponent[] = [
      { id: 'skeleton', boneName: null, mesh: carrier, originalName: 'Skeleton' },
    ]

    expect(() => exportAvatarFBX(formatted, 'EmptyAvatar')).toThrow(
      /No bit meshes survived the formatter pipeline/
    )
  })
})

// ---------------------------------------------------------------------------
// Texture embedding — Texture + Video objects in FBX output
// ---------------------------------------------------------------------------

describe('Texture embedding in FBX', () => {
  let texParsed: ParsedFBX
  let texBytes: Uint8Array

  // Fake 8-byte "PNG" payload for testing (not a real PNG, just verifiable bytes)
  const fakePng = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0xDE, 0xAD, 0xBE, 0xEF])

  beforeAll(async () => {
    const formatted = buildMinimalFormatted()
    // Provide texture data for the single bit mesh (index 0 after filtering skeleton)
    const perMeshTextures: (MaterialTextures | null)[] = [
      {
        DiffuseColor: fakePng,
        Bump: new Uint8Array([0x01, 0x02, 0x03, 0x04]),
        EmissiveColor: new Uint8Array([0x0A, 0x0B]),
      },
    ]
    const blob = exportAvatarFBX(formatted, 'TexturedAvatar', perMeshTextures).blob
    const buffer = await blob.arrayBuffer()
    texBytes = new Uint8Array(buffer)
    texParsed = parseFBX(texBytes)
  })

  it('produces a valid FBX with no parse errors', () => {
    expect(texParsed.headerErrors).toHaveLength(0)
    expect(texParsed.nodes.length).toBeGreaterThan(0)
  })

  it('Objects section contains Texture nodes for each provided texture', () => {
    const objects = findTop(texParsed.nodes, 'Objects')!
    const textures = objects.children.filter(n => n.name === 'Texture')
    // We provided 3 textures (DiffuseColor, Bump, EmissiveColor)
    expect(textures.length).toBe(3)
  })

  it('each Texture node has Type = TextureVideoClip and Version = 202', () => {
    const objects = findTop(texParsed.nodes, 'Objects')!
    const textures = objects.children.filter(n => n.name === 'Texture')
    for (const tex of textures) {
      const typeNode = findChild(tex, 'Type')!
      expect(decodeStr(typeNode.props[0])).toBe('TextureVideoClip')
      const verNode = findChild(tex, 'Version')!
      expect(verNode.props[0].value).toBe(202)
    }
  })

  it('each Texture has a UseMaterial property in Properties70', () => {
    const objects = findTop(texParsed.nodes, 'Objects')!
    const textures = objects.children.filter(n => n.name === 'Texture')
    for (const tex of textures) {
      const props70 = findChild(tex, 'Properties70')!
      const useMat = props70.children.find(
        c => c.name === 'P' && decodeStr(c.props[0]) === 'UseMaterial',
      )
      expect(useMat).toBeDefined()
    }
  })

  it('each Texture has a Media child node referencing the Video by FBX name', () => {
    const objects = findTop(texParsed.nodes, 'Objects')!
    const textures = objects.children.filter(n => n.name === 'Texture')
    for (const tex of textures) {
      const media = findChild(tex, 'Media')
      expect(media, 'Texture must have a Media child node for Unity texture extraction').toBeDefined()
      // Media value should contain \x00\x01Video class separator
      const mediaStr = decodeStr(media!.props[0])
      expect(mediaStr.length).toBeGreaterThan(0)
    }
  })

  it('each Video has a Properties70 with Path property', () => {
    const objects = findTop(texParsed.nodes, 'Objects')!
    const videos = objects.children.filter(n => n.name === 'Video')
    for (const vid of videos) {
      const props70 = findChild(vid, 'Properties70')
      expect(props70, 'Video must have Properties70 with Path').toBeDefined()
      const pathProp = props70!.children.find(
        c => c.name === 'P' && decodeStr(c.props[0]) === 'Path',
      )
      expect(pathProp, 'Video Properties70 must contain a Path property').toBeDefined()
    }
  })

  it('Objects section contains Video nodes for each texture', () => {
    const objects = findTop(texParsed.nodes, 'Objects')!
    const videos = objects.children.filter(n => n.name === 'Video')
    expect(videos.length).toBe(3)
  })

  it('each Video node has a Content property with raw bytes', () => {
    const objects = findTop(texParsed.nodes, 'Objects')!
    const videos = objects.children.filter(n => n.name === 'Video')
    for (const vid of videos) {
      const content = findChild(vid, 'Content')!
      expect(content).toBeDefined()
      expect(content.props[0].type).toBe('R')
      const bytes = content.props[0].value as Uint8Array
      expect(bytes.length).toBeGreaterThan(0)
    }
  })

  it('the DiffuseColor Video contains the exact PNG bytes we provided', () => {
    const objects = findTop(texParsed.nodes, 'Objects')!
    const videos = objects.children.filter(n => n.name === 'Video')
    // Find the video whose name contains "DiffuseColor"
    const diffuseVideo = videos.find(v => decodeStr(v.props[1]).includes('DiffuseColor'))
    expect(diffuseVideo).toBeDefined()
    const content = findChild(diffuseVideo!, 'Content')!
    const bytes = content.props[0].value as Uint8Array
    expect(bytes.length).toBe(fakePng.length)
    for (let i = 0; i < fakePng.length; i++) {
      expect(bytes[i]).toBe(fakePng[i])
    }
  })

  it('Connections contain OP connections binding textures to materials', () => {
    const conns = findTop(texParsed.nodes, 'Connections')!
    const opConns = conns.children.filter(c => decodeStr(c.props[0]) === 'OP')
    // 3 textures → 4 OP connections: DiffuseColor, Bump, NormalMap (alias for Bump), EmissiveColor
    // Bump is connected to both "Bump" AND "NormalMap" for cross-Unity-version compatibility.
    expect(opConns.length).toBe(4)

    const propNames = opConns.map(c => decodeStr(c.props[3]))
    expect(propNames).toContain('DiffuseColor')
    expect(propNames).toContain('Bump')
    expect(propNames).toContain('NormalMap')
    expect(propNames).toContain('EmissiveColor')
  })

  it('Connections contain OO connections binding videos to textures', () => {
    const objects = findTop(texParsed.nodes, 'Objects')!
    const textureIds = new Set(
      objects.children.filter(n => n.name === 'Texture').map(n => n.props[0].value as number)
    )
    const videoIds = new Set(
      objects.children.filter(n => n.name === 'Video').map(n => n.props[0].value as number)
    )

    const conns = findTop(texParsed.nodes, 'Connections')!
    const videoToTexConns = conns.children.filter(c => {
      const srcId = c.props[1].value as number
      const dstId = c.props[2].value as number
      return videoIds.has(srcId) && textureIds.has(dstId) && decodeStr(c.props[0]) === 'OO'
    })
    // 3 video→texture connections
    expect(videoToTexConns.length).toBe(3)
  })

  it('Definitions counts include Texture and Video types', () => {
    const defs = findTop(texParsed.nodes, 'Definitions')!
    const objTypes = defs.children.filter(c => c.name === 'ObjectType')
    const texType = objTypes.find(ot => decodeStr(ot.props[0]) === 'Texture')
    const vidType = objTypes.find(ot => decodeStr(ot.props[0]) === 'Video')
    expect(texType).toBeDefined()
    expect(vidType).toBeDefined()
    expect(findChild(texType!, 'Count')!.props[0].value).toBe(3)
    expect(findChild(vidType!, 'Count')!.props[0].value).toBe(3)

    // PropertyTemplate blocks are required by Unity's Autodesk FBX SDK
    const texTemplate = texType!.children.find(c => c.name === 'PropertyTemplate')
    const vidTemplate = vidType!.children.find(c => c.name === 'PropertyTemplate')
    expect(texTemplate).toBeDefined()
    expect(decodeStr(texTemplate!.props[0])).toBe('FbxFileTexture')
    expect(vidTemplate).toBeDefined()
    expect(decodeStr(vidTemplate!.props[0])).toBe('FbxVideo')

    // Material needs FbxSurfacePhong template
    const matType = objTypes.find(ot => decodeStr(ot.props[0]) === 'Material')
    const matTemplate = matType!.children.find(c => c.name === 'PropertyTemplate')
    expect(matTemplate).toBeDefined()
    expect(decodeStr(matTemplate!.props[0])).toBe('FbxSurfacePhong')
  })

  it('Definitions::Count includes texture and video objects', () => {
    const defs = findTop(texParsed.nodes, 'Definitions')!
    const count = findChild(defs, 'Count')!.props[0].value as number
    const objTypes = defs.children.filter(c => c.name === 'ObjectType')
    const sum = objTypes.reduce((s, ot) => {
      const cnt = findChild(ot, 'Count')?.props[0].value as number ?? 0
      return s + cnt
    }, 0)
    expect(count).toBe(sum)
  })

  it('footer is still valid with embedded textures', () => {
    const FINAL_MAGIC = [
      0xF8, 0x5A, 0x8C, 0x6A, 0xDE, 0xF5, 0xD9, 0x7E,
      0xEC, 0xE9, 0x0C, 0xE3, 0x75, 0x8F, 0x29, 0x0B,
    ]
    const start = texBytes.length - 16
    for (let i = 0; i < 16; i++) {
      expect(texBytes[start + i]).toBe(FINAL_MAGIC[i])
    }
  })

  it('all connection IDs reference valid Objects', () => {
    const objects = findTop(texParsed.nodes, 'Objects')!
    const objIds = new Set<number>(
      objects.children.map(n => n.props[0].value as number),
    )
    objIds.add(0) // scene root

    const conns = findTop(texParsed.nodes, 'Connections')!
    for (const c of conns.children) {
      const srcId = c.props[1].value as number
      const dstId = c.props[2].value as number
      expect(objIds.has(srcId), `connection src ID ${srcId} not found in Objects`).toBe(true)
      expect(objIds.has(dstId), `connection dst ID ${dstId} not found in Objects`).toBe(true)
    }
  })
})

// ---------------------------------------------------------------------------
// BindPose world-space position correctness
//
// Regression tests for the stale matrixWorld bug in glbExport.ts where
// armatureNode.updateMatrix() updated armature.matrix but NOT armature.matrixWorld,
// causing child bone world matrices to be 100× too small when computing boneInverses.
//
// These tests verify two invariants:
//   1. The BindPose matrix for each bone has the correct world-space translation
//      (matches the hierarchical sum of Lcl Translation values from Armature → bone).
//   2. The Cluster TransformLink for a bone equals the bone's BindPose world matrix.
//
// Failure mode (pre-fix): Hips BindPose translation ≈ (0, 0.01, 0) instead of (0, 1, 0).
// ---------------------------------------------------------------------------

/**
 * Extracts bone name → FBX object ID from LimbNode Model nodes.
 * The FBX name format is "BoneName\x00\x01Model" — we split on \x00.
 */
function getBoneObjectIds(p: ParsedFBX): Map<string, number> {
  const objects = findTop(p.nodes, 'Objects')!
  const result = new Map<string, number>()
  for (const n of objects.children) {
    if (n.name !== 'Model') continue
    if (!(n.props[2]?.value instanceof Uint8Array)) continue
    if (decodeStr(n.props[2]) !== 'LimbNode') continue
    const raw = n.props[1].value as Uint8Array
    const sep = Array.from(raw).indexOf(0x00)
    const name = String.fromCharCode(...raw.slice(0, sep < 0 ? raw.length : sep))
    result.set(name, n.props[0].value as number)
  }
  return result
}

/**
 * Returns the 16-element row-major FBX matrix from the BindPose PoseNode
 * for the given FBX object ID, or null if not found.
 *
 * mat4FBX layout (row-major): tx at [3], ty at [7], tz at [11].
 */
function getBindPoseMat(p: ParsedFBX, objId: number): number[] | null {
  const objects = findTop(p.nodes, 'Objects')!
  const pose = objects.children.find(
    n => n.name === 'Pose' &&
      n.props[2]?.value instanceof Uint8Array &&
      decodeStr(n.props[2]) === 'BindPose',
  )
  if (!pose) return null
  for (const pn of pose.children.filter(c => c.name === 'PoseNode')) {
    if (findChild(pn, 'Node')?.props[0].value === objId) {
      return findChild(pn, 'Matrix')?.props[0].value as number[] ?? null
    }
  }
  return null
}

/**
 * Finds the Cluster Deformer FBX node connected to the given bone object ID.
 * Connection direction in the FBX: bone → cluster (src=boneId, dst=clusterId).
 */
function getClusterForBone(p: ParsedFBX, boneId: number): FBXNode | null {
  const objects = findTop(p.nodes, 'Objects')!
  const conns = findTop(p.nodes, 'Connections')!
  const clusterSet = new Set(
    objects.children
      .filter(n => n.name === 'Deformer' && n.props[2]?.value instanceof Uint8Array && decodeStr(n.props[2]) === 'Cluster')
      .map(n => n.props[0].value as number),
  )
  const conn = conns.children.find(c =>
    decodeStr(c.props[0]) === 'OO' &&
    c.props[1].value === boneId &&
    clusterSet.has(c.props[2].value as number),
  )
  if (!conn) return null
  const clusterId = conn.props[2].value as number
  return objects.children.find(n => n.props[0].value === clusterId) ?? null
}

/**
 * Extracts the Lcl Translation [x, y, z] values from a LimbNode Model node in
 * the parsed FBX Objects section.  Returns null if the bone is not found.
 */
function getBoneLclTranslation(p: ParsedFBX, boneName: string): [number, number, number] | null {
  const objects = findTop(p.nodes, 'Objects')!
  const limbNode = objects.children.find((n) => {
    if (n.name !== 'Model') return false
    if (!(n.props[2]?.value instanceof Uint8Array)) return false
    if (decodeStr(n.props[2]) !== 'LimbNode') return false
    const raw = n.props[1].value as Uint8Array
    const sep = Array.from(raw).indexOf(0x00)
    const name = String.fromCharCode(...raw.slice(0, sep < 0 ? raw.length : sep))
    return name === boneName
  })
  if (!limbNode) return null
  const p70 = findChild(limbNode, 'Properties70')
  if (!p70) return null
  const lcl = p70.children.find((c) => c.name === 'P' && decodeStr(c.props[0]) === 'Lcl Translation')
  if (!lcl) return null
  return [
    lcl.props[4].value as number,
    lcl.props[5].value as number,
    lcl.props[6].value as number,
  ]
}

describe('BindPose world-space position correctness', () => {
  it('Hips BindPose matrix is identity (bone-local vertex architecture)', () => {
    // New architecture: vertices are stored in bone-local space and TransformLink=identity.
    // BindPose matrices must also be identity so skinning formula is consistent:
    //   vertex_final = bone_current × identity × vertex_bone_local = correct world pos.
    // The bone's world position is encoded in Lcl Translation, not in BindPose.
    const ids = getBoneObjectIds(parsed)
    const hipsId = ids.get('Hips')
    expect(hipsId, 'Hips LimbNode must be present in Objects').toBeDefined()
    const mat = getBindPoseMat(parsed, hipsId!)
    expect(mat, 'Hips must have a BindPose PoseNode').not.toBeNull()
    // Identity matrix: diagonal = 1, translation [12,13,14] = 0.
    expect(mat![12]).toBeCloseTo(0, 5)   // tx = 0 (identity)
    expect(mat![13]).toBeCloseTo(0, 5)   // ty = 0 (identity)
    expect(mat![14]).toBeCloseTo(0, 5)   // tz = 0 (identity)
    expect(mat![0]).toBeCloseTo(1,  5)   // diagonal r00 = 1
    expect(mat![5]).toBeCloseTo(1,  5)   // diagonal r11 = 1
    expect(mat![10]).toBeCloseTo(1, 5)   // diagonal r22 = 1
  })

  it('Spine BindPose matrix is identity (bone-local vertex architecture)', () => {
    // All bone BindPose matrices are identity in the new architecture.
    // The Spine's position (world 1.1 m) is encoded in Lcl Translation, not BindPose.
    const ids = getBoneObjectIds(parsed)
    const spineId = ids.get('Spine')
    expect(spineId, 'Spine LimbNode must be present in Objects').toBeDefined()
    const mat = getBindPoseMat(parsed, spineId!)
    expect(mat, 'Spine must have a BindPose PoseNode').not.toBeNull()
    expect(mat![12]).toBeCloseTo(0, 5)   // tx = 0 (identity)
    expect(mat![13]).toBeCloseTo(0, 5)   // ty = 0 (identity)
    expect(mat![14]).toBeCloseTo(0, 5)   // tz = 0 (identity)
  })

  it('Cluster TransformLink for Hips matches Hips BindPose world matrix', () => {
    // TransformLink must equal the bone world matrix at bind pose so skinning
    // equation collapses correctly. Inconsistency here causes mesh/joint misalignment.
    const ids = getBoneObjectIds(parsed)
    const hipsId = ids.get('Hips')!
    const bindMat = getBindPoseMat(parsed, hipsId)!
    const cluster = getClusterForBone(parsed, hipsId)
    expect(cluster, 'A Cluster connected to Hips must exist').not.toBeNull()
    const tlink = findChild(cluster!, 'TransformLink')
    expect(tlink, 'Cluster must have a TransformLink').toBeDefined()
    const linkMat = tlink!.props[0].value as number[]
    expect(linkMat.length).toBe(16)
    // TransformLink must match BindPose matrix for Hips.
    // Translation is at indices [12,13,14] in mat4FBX (non-transposed).
    expect(linkMat[12]).toBeCloseTo(bindMat[12], 5)  // tx
    expect(linkMat[13]).toBeCloseTo(bindMat[13], 5)  // ty
    expect(linkMat[14]).toBeCloseTo(bindMat[14], 5)  // tz
  })
})

// ---------------------------------------------------------------------------
// Regression: Bone Lcl Translation with armature scale
//
// Real-world avatar GLBs import with armature.scale = (0.01, 0.01, 0.01) to
// convert the Mixamo centimetre skeleton to metres.  Bone.position values are
// therefore in centimetre armature-local space (e.g. Hips at y=95 cm).
//
// The exporter must write FBX Lcl Translation in metres, derived from
// boneWorldMatrices, not from bone.position.  If bone.position is written
// directly, Hips appears at y=95 in FBX while TransformLink/BindPose stay at
// y=0.95 — the classic 100× double-transformation mismatch in Unity.
// ---------------------------------------------------------------------------

describe('Bone Lcl Translation with armature scale (regression)', () => {
  let armParsed: ParsedFBX

  beforeAll(() => {
    // Simulate a real GLB skeleton: armature at 0.01 scale, bones in cm space.
    const armature = new THREE.Object3D()
    armature.scale.set(0.01, 0.01, 0.01)

    const hips = new THREE.Bone()
    hips.name = 'Hips'
    hips.position.set(0, 95, 0)   // 95 cm in armature-local space → 0.95 m world

    const spine = new THREE.Bone()
    spine.name = 'Spine'
    spine.position.set(0, 15, 0)  // 15 cm local to Hips → y=1.10 m world

    hips.add(spine)
    armature.add(hips)

    // Propagate world matrices through the full hierarchy (armature → hips → spine)
    armature.updateMatrixWorld(true)

    const bones = [hips, spine]
    const boneInverses = bones.map((b) => new THREE.Matrix4().copy(b.matrixWorld).invert())
    const skeleton = new THREE.Skeleton(bones, boneInverses)

    // Minimal SkinnedMesh (carrier) so exportAvatarFBX has a valid scene graph
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',   new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0, 1,1,0], 3))
    geo.setAttribute('normal',     new THREE.Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1, 0,0,1], 3))
    geo.setAttribute('uv',         new THREE.Float32BufferAttribute([0,0, 1,0, 0,1, 1,1], 2))
    geo.setAttribute('skinIndex',  new THREE.Uint16BufferAttribute([0,0,0,0, 0,0,0,0, 1,0,0,0, 1,0,0,0], 4))
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0], 4))
    geo.setIndex([0,1,2, 1,3,2])

    const carrier = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial())
    carrier.name = 'SkeletonCarrier'
    carrier.bind(skeleton, new THREE.Matrix4())

    // Minimal bit mesh — rigid skin to Hips (bone 0)
    const bitGeo = new THREE.BufferGeometry()
    bitGeo.setAttribute('position',   new THREE.Float32BufferAttribute([0,0,0, 0.1,0,0, 0,0.1,0, 0.1,0.1,0], 3))
    bitGeo.setAttribute('normal',     new THREE.Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1, 0,0,1], 3))
    bitGeo.setAttribute('uv',         new THREE.Float32BufferAttribute([0,0, 1,0, 0,1, 1,1], 2))
    bitGeo.setAttribute('skinIndex',  new THREE.Uint16BufferAttribute([0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0], 4))
    bitGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0], 4))
    bitGeo.setIndex([0,1,2, 1,3,2])
    const bit = new THREE.SkinnedMesh(bitGeo, new THREE.MeshStandardMaterial({ color: 0xff8800 }))
    bit.name = 'TestBit'
    bit.bind(skeleton, new THREE.Matrix4())

    const components: ExportComponent[] = [
      { id: 'skeleton', boneName: null,   mesh: carrier, originalName: 'SkeletonCarrier' },
      { id: 'bit-001',  boneName: 'Hips', mesh: bit,     originalName: 'TestBit' },
    ]

    const blob = exportAvatarFBX(components, 'ArmatureScaleTest').blob
    return blob.arrayBuffer().then((buf) => {
      armParsed = parseFBX(new Uint8Array(buf))
    })
  })

  it('Hips Lcl Translation Y ≈ 95 cm (world 0.95 m × 100, derived from matrixWorld)', () => {
    // FBX uses UnitScaleFactor=1 (cm), so bone translations are in centimetres.
    // World position in metres = armature.scale(0.01) × bone.position(95) = 0.95 m.
    // Written in cm: 0.95 m × 100 = 95 cm.
    const lcl = getBoneLclTranslation(armParsed, 'Hips')
    expect(lcl, 'Hips LimbNode must be in Objects').not.toBeNull()
    expect(lcl![0]).toBeCloseTo(0,  4)   // x = 0 cm
    expect(lcl![1]).toBeCloseTo(95, 4)   // y = 95 cm (0.95 m world)
    expect(lcl![2]).toBeCloseTo(0,  4)   // z = 0 cm
  })

  it('Spine Lcl Translation Y ≈ 15 cm (parent-local world 0.15 m × 100)', () => {
    // Spine world = (0, 1.10, 0) m.  FBX Lcl = Hips_world^-1 × Spine_world → (0, 0.15, 0) m.
    // Written in cm: 0.15 m × 100 = 15 cm.
    const lcl = getBoneLclTranslation(armParsed, 'Spine')
    expect(lcl, 'Spine LimbNode must be in Objects').not.toBeNull()
    expect(lcl![0]).toBeCloseTo(0,  4)   // x = 0 cm
    expect(lcl![1]).toBeCloseTo(15, 4)   // y = 15 cm (0.15 m parent-local)
    expect(lcl![2]).toBeCloseTo(0,  4)   // z = 0 cm
  })

  it('Hips BindPose is identity and Lcl Translation carries the world position', () => {
    // In the bone-local vertex architecture, BindPose = identity and
    // the bone world position is encoded in Lcl Translation.
    const ids = getBoneObjectIds(armParsed)
    const hipsId = ids.get('Hips')
    expect(hipsId, 'Hips must exist in Objects').toBeDefined()
    const bindMat = getBindPoseMat(armParsed, hipsId!)
    expect(bindMat, 'Hips must have a BindPose entry').not.toBeNull()
    // BindPose must be identity (translation = 0)
    expect(bindMat![13]).toBeCloseTo(0, 4)   // ty = 0 (identity)
    // World position is correctly encoded in Lcl Translation (tested separately)
    const lcl = getBoneLclTranslation(armParsed, 'Hips')
    expect(lcl).not.toBeNull()
    expect(lcl![1]).toBeCloseTo(95, 4)   // world Y = 95 cm in Lcl Translation
  })

  it('Spine OO connection parent is Hips (not Armature) — FK regression guard', () => {
    // Regression guard: a prior exporter bug wrote Spine's OO connection dst as
    // armatureId (treating it as a root bone) while LclTranslation was already
    // parent-local.  This caused Blender / Unity FK evaluation to place Spine near
    // the scene origin in Pose Position, making the entire mesh explode.
    const ids = getBoneObjectIds(armParsed)
    const spineId = ids.get('Spine')
    const hipsId  = ids.get('Hips')
    expect(spineId, 'Spine LimbNode must be in Objects').toBeDefined()
    expect(hipsId,  'Hips LimbNode must be in Objects').toBeDefined()

    const conns = findTop(armParsed.nodes, 'Connections')!
    // Spine is the src (child) in its bone→parent OO connection.
    const spineParentConn = conns.children.find(c =>
      decodeStr(c.props[0]) === 'OO' &&
      c.props[1].value === spineId,
    )
    expect(spineParentConn, 'Spine must have an OO parent connection').toBeDefined()
    // dst must be Hips, not the Armature Model.
    expect(spineParentConn!.props[2].value).toBe(hipsId!)
  })
})

// ---------------------------------------------------------------------------
// Full pipeline simulation: clone → scale-bake → updateMatrixWorld → FBX
//
// This mirrors the exact sequence in glbExport.ts:
//   1. Clone the skeleton scene (after applyPose baked arm rotations)
//   2. Bake armature scale: child.position.multiply(armScale); armature.scale = 1
//   3. skeletonClone.updateMatrixWorld(true)
//   4. boneInverses = clonedBones.map(b => inv(b.matrixWorld))
//   5. exportAvatarFBX(formatted, ...)
//
// If ANY of these steps corrupts bone world matrices, the BindPose will be
// wrong (all bones at origin).  This describe block is the regression guard
// for the "starburst at origin" bug seen in Blender / Unity.
// ---------------------------------------------------------------------------

describe('Full pipeline simulation: clone + scale-bake + updateMatrixWorld', () => {
  let pipelineParsed: ParsedFBX

  beforeAll(() => {
    // ------------------------------------------------------------------
    // Step 1: Build a "live" skeleton scene (simulating skeletonGLTFScene)
    // Matches Mixamo GLB layout: armature scale=0.01, bones in cm units.
    // ------------------------------------------------------------------
    const liveScene = new THREE.Group()
    liveScene.name = 'Scene'

    const armature = new THREE.Object3D()
    armature.name = 'Armature'
    armature.scale.set(0.01, 0.01, 0.01)
    liveScene.add(armature)

    const hips = new THREE.Bone()
    hips.name = 'Hips'
    hips.position.set(0, 95, 0)   // 95 cm → 0.95 m world

    const spine = new THREE.Bone()
    spine.name = 'Spine'
    spine.position.set(0, 15, 0)  // 15 cm local → y=1.10 m world

    // Apply a realistic A-pose rotation to Hips (slight XZ lean, matches Mixamo)
    hips.quaternion.setFromEuler(new THREE.Euler(0.05, 0, 0, 'XYZ'))

    hips.add(spine)
    armature.add(hips)

    // Propagate world matrices (simulating R3F live scene state after applyPose)
    liveScene.updateMatrixWorld(true)

    // ------------------------------------------------------------------
    // Step 2: Clone the skeleton scene (simulating skeletonScene.clone(true))
    // ------------------------------------------------------------------
    const skeletonClone = liveScene.clone(true)

    // Build clonedBoneMap from the clone
    const clonedBoneMap = new Map<string, THREE.Object3D>()
    skeletonClone.traverse((obj) => { clonedBoneMap.set(obj.name, obj) })

    // ------------------------------------------------------------------
    // Step 3: Bake armature scale (exact code from glbExport.ts lines 439-451)
    // ------------------------------------------------------------------
    const armatureNode = clonedBoneMap.get('Armature')
    if (armatureNode) {
      const armScale = armatureNode.scale.clone()
      if (Math.abs(armScale.x - 1) > 1e-5) {
        armatureNode.traverse((child) => {
          if (child === armatureNode) return
          child.position.multiply(armScale)
          child.updateMatrix()
        })
        armatureNode.scale.set(1, 1, 1)
        armatureNode.updateMatrix()
      }
    }

    // ------------------------------------------------------------------
    // Step 4: Re-propagate world matrices (glbExport.ts line 468)
    // ------------------------------------------------------------------
    skeletonClone.updateMatrixWorld(true)

    // ------------------------------------------------------------------
    // Step 5: Build clonedBones and boneInverses (glbExport.ts lines 483-503)
    // ------------------------------------------------------------------
    const boneNames = ['Hips', 'Spine']
    const clonedBones: THREE.Bone[] = []
    for (const name of boneNames) {
      const b = clonedBoneMap.get(name)
      if (b) clonedBones.push(b as THREE.Bone)
    }

    const boneInverses = clonedBones.map((b) => {
      const inv = new THREE.Matrix4()
      inv.copy(b.matrixWorld).invert()
      return inv
    })

    const skeleton = new THREE.Skeleton(clonedBones, boneInverses)

    // ------------------------------------------------------------------
    // Step 6: Build foundMesh (skeleton carrier) and formatted components
    // ------------------------------------------------------------------
    const carrierGeo = new THREE.BufferGeometry()
    carrierGeo.setAttribute('position',   new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0], 3))
    carrierGeo.setAttribute('normal',     new THREE.Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1], 3))
    carrierGeo.setAttribute('uv',         new THREE.Float32BufferAttribute([0,0, 1,0, 0.5,1], 2))
    carrierGeo.setAttribute('skinIndex',  new THREE.Uint16BufferAttribute([0,0,0,0, 0,0,0,0, 0,0,0,0], 4))
    carrierGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4))
    carrierGeo.setIndex([0,1,2])
    const foundMesh = new THREE.SkinnedMesh(carrierGeo, new THREE.MeshBasicMaterial())
    foundMesh.name = 'SkeletonCarrier'
    foundMesh.bind(skeleton, new THREE.Matrix4())

    // Bit mesh (rigid skin to Hips)
    const bitGeo = new THREE.BufferGeometry()
    bitGeo.setAttribute('position',   new THREE.Float32BufferAttribute([0,0,0, 0.1,0,0, 0,0.1,0], 3))
    bitGeo.setAttribute('normal',     new THREE.Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1], 3))
    bitGeo.setAttribute('uv',         new THREE.Float32BufferAttribute([0,0, 1,0, 0.5,1], 2))
    bitGeo.setAttribute('skinIndex',  new THREE.Uint16BufferAttribute([0,0,0,0, 0,0,0,0, 0,0,0,0], 4))
    bitGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4))
    bitGeo.setIndex([0,1,2])
    const bit = new THREE.SkinnedMesh(bitGeo, new THREE.MeshBasicMaterial())
    bit.name = 'TestBit'
    bit.bind(skeleton, new THREE.Matrix4())

    const formatted: ExportComponent[] = [
      { id: 'skeleton', boneName: null,   mesh: foundMesh, originalName: 'SkeletonCarrier' },
      { id: 'bit-001',  boneName: 'Hips', mesh: bit,       originalName: 'TestBit' },
    ]

    // ------------------------------------------------------------------
    // Step 7: Export FBX (glbExport.ts line 828)
    // ------------------------------------------------------------------
    const blob = exportAvatarFBX(formatted, 'PipelineTest').blob
    return blob.arrayBuffer().then((buf) => {
      pipelineParsed = parseFBX(new Uint8Array(buf))
    })
  })

  it('Hips BindPose is identity and Lcl Translation Y ≈ 95 cm after pipeline', () => {
    // In the bone-local architecture: BindPose = identity, Lcl Translation carries world position.
    // Pipeline correctness is validated via Lcl Translation (not BindPose).
    const ids = getBoneObjectIds(pipelineParsed)
    const hipsId = ids.get('Hips')
    expect(hipsId, 'Hips must exist in Objects').toBeDefined()
    const bindMat = getBindPoseMat(pipelineParsed, hipsId!)
    expect(bindMat, 'Hips must have a BindPose entry').not.toBeNull()
    expect(bindMat![13]).toBeCloseTo(0, 3)  // BindPose = identity
    // World position still validated via Lcl Translation
    const lcl = getBoneLclTranslation(pipelineParsed, 'Hips')
    expect(lcl).not.toBeNull()
    expect(lcl![1]).toBeCloseTo(95, 3)  // 95 cm (0.95 m)
  })

  it('Spine BindPose is identity after pipeline (world pos via Lcl Translation)', () => {
    // BindPose = identity; Spine world Y ≈ 110 cm is validated via Lcl Translation.
    const ids = getBoneObjectIds(pipelineParsed)
    const spineId = ids.get('Spine')
    expect(spineId, 'Spine must exist in Objects').toBeDefined()
    const bindMat = getBindPoseMat(pipelineParsed, spineId!)
    expect(bindMat, 'Spine must have a BindPose entry').not.toBeNull()
    expect(bindMat![13]).toBeCloseTo(0, 3)  // BindPose = identity
    // Spine is 15 cm parent-local, so Lcl Translation Y ≈ 15 cm (not 110 cm).
    const lcl = getBoneLclTranslation(pipelineParsed, 'Spine')
    expect(lcl).not.toBeNull()
    expect(lcl![1]).toBeCloseTo(15, 0)  // ±0.5 cm (parent-relative local)
  })

  it('Hips Lcl Translation Y ≈ 95 cm after full pipeline', () => {
    const lcl = getBoneLclTranslation(pipelineParsed, 'Hips')
    expect(lcl, 'Hips LimbNode must be in parsed FBX').not.toBeNull()
    expect(lcl![1]).toBeCloseTo(95, 3)
  })

  it('all bone BindPose matrices are identity and Lcl Translation carries bone positions (starburst regression guard)', () => {
    // New architecture: BindPose = identity for all bones (consistent with TransformLink=identity).
    // Starburst-at-origin is now prevented by ensuring Lcl Translations are correct.
    const ids = getBoneObjectIds(pipelineParsed)
    const pose = findTop(pipelineParsed.nodes, 'Objects')!.children
      .find(n => n.name === 'Pose' && decodeStr(n.props[2]) === 'BindPose')
    expect(pose, 'Pose node must exist').toBeDefined()

    const poseNodes = pose!.children.filter(n => n.name === 'PoseNode')

    // Collect all LimbNode ids (bones only — not Armature or Mesh)
    const boneModelIds = new Set<number>()
    for (const [boneName] of ids) {
      const id = ids.get(boneName)
      if (id !== undefined) boneModelIds.add(id)
    }

    // All bone BindPose matrices must be identity (translation = 0)
    for (const pn of poseNodes) {
      const nodeIdProp = pn.children.find(c => c.name === 'Node')
      const matProp    = pn.children.find(c => c.name === 'Matrix')
      if (!nodeIdProp || !matProp) continue
      const nodeId = nodeIdProp.props[0].value as number
      if (!boneModelIds.has(nodeId)) continue  // skip armature & mesh entries

      const mat = matProp.props[0].value as number[]
      const tx = mat[12], ty = mat[13], tz = mat[14]
      const allZero = Math.abs(tx) < 0.1 && Math.abs(ty) < 0.1 && Math.abs(tz) < 0.1
      expect(allZero, `Bone BindPose must be identity (found: tx=${tx}, ty=${ty}, tz=${tz})`).toBe(true)
    }

    // Starburst guard: Hips Lcl Translation must be non-zero (not starburst)
    const hipsLcl = getBoneLclTranslation(pipelineParsed, 'Hips')
    expect(hipsLcl).not.toBeNull()
    const [hx, hy, hz] = hipsLcl!
    const hipsTooClose = Math.abs(hx) < 0.1 && Math.abs(hy) < 0.1 && Math.abs(hz) < 0.1
    expect(hipsTooClose, `Hips Lcl Translation must not be all-zero (starburst): [${hx},${hy},${hz}]`).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// Z-up armature rotation bake regression test
//
// The Mixamo skeleton GLB stores the Armature node with +90°X rotation and
// scale=0.01.  Skeleton.tsx resets that rotation to identity for animation
// compatibility, but this corrupts the bind pose: Hips world Y drops from
// ~1.06 m to ~0.011 m (the "starburst at origin" bug in Blender / Unity).
//
// The fix: store the original armature quaternion BEFORE reset, then in the
// export pipeline apply it to the direct-child bone positions AFTER the scale
// bake.  This test verifies that the full bake pipeline produces the correct
// Hips BindPose Y ≈ 1.0613 m.
// ---------------------------------------------------------------------------

describe('Z-up armature rotation bake: starburst-at-origin regression', () => {
  let pipelineParsed: ParsedFBX

  beforeAll(async () => {
    // ------------------------------------------------------------------
    // Step 1: Build live skeleton scene as loaded from the Mixamo GLB.
    //         Armature has +90°X rotation and scale=0.01.
    //         Bone LOCAL positions use Z-up Blender cm units.
    // ------------------------------------------------------------------
    const liveScene = new THREE.Group()
    liveScene.name = 'Scene'

    const armature = new THREE.Object3D()
    armature.name = 'Armature'
    // Actual Mixamo GLB armature: rotation quaternion [0.7071, 0, 0, 0.7071] = +90°X
    armature.quaternion.set(0.7071067811865476, 0, 0, 0.7071067811865476)
    armature.scale.set(0.01, 0.01, 0.01)
    liveScene.add(armature)

    const hips = new THREE.Bone()
    hips.name = 'Hips'
    // Z-up Blender cm: x=0.16, y=1.11 (pelvis height), z=-106.13 (forward in Blender)
    hips.position.set(0.16, 1.11, -106.13)
    // Real Mixamo skeleton: Hips has Rx(-90°) local rotation to counter the
    // Armature's +90°X.  After premultiply(+90°X): Rx(+90°)×Rx(-90°) = identity.
    hips.quaternion.set(-0.7071067811865476, 0, 0, 0.7071067811865476)

    const spine = new THREE.Bone()
    spine.name = 'Spine'
    spine.position.set(0, 9.49, -1.39)  // Actual Mixamo Spine local offset

    hips.add(spine)
    armature.add(hips)
    liveScene.updateMatrixWorld(true)

    // ------------------------------------------------------------------
    // Step 2: Simulate Skeleton.tsx — store original armature quaternion
    //         BEFORE resetting it to identity for animation compatibility.
    // ------------------------------------------------------------------
    const originalArmQuat = armature.quaternion.clone()
    armature.rotation.set(0, 0, 0)  // Skeleton.tsx: child.rotation.set(0, 0, 0)
    liveScene.updateMatrixWorld(true)

    // ------------------------------------------------------------------
    // Step 3: Clone (glbExport.ts)
    // ------------------------------------------------------------------
    const skeletonClone = liveScene.clone(true)
    const clonedBoneMap = new Map<string, THREE.Object3D>()
    skeletonClone.traverse((obj) => { clonedBoneMap.set(obj.name, obj) })

    // ------------------------------------------------------------------
    // Step 4: Scale bake — multiply all descendant positions by armScale
    //         (glbExport.ts lines 439-451)
    // ------------------------------------------------------------------
    const armatureNode = clonedBoneMap.get('Armature')!
    const armScale = armatureNode.scale.clone()
    armatureNode.traverse((child) => {
      if (child === armatureNode) return
      child.position.multiply(armScale)
      child.updateMatrix()
    })
    armatureNode.scale.set(1, 1, 1)
    armatureNode.updateMatrix()

    // ------------------------------------------------------------------
    // Step 5 (NEW FIX): Rotation bake — apply original armature quaternion
    //         to each direct child of the armature so the Z-up positions
    //         AND rotations are converted to Y-up world space.
    //         glbExport.ts: uses geometric detection (rootBone.z < -0.5)
    //         then applies: position.applyQuaternion + quaternion.premultiply
    // ------------------------------------------------------------------
    for (const child of armatureNode.children) {
      child.position.applyQuaternion(originalArmQuat)
      child.quaternion.premultiply(originalArmQuat)   // Rx(+90°) × Rx(-90°) = identity
      child.updateMatrix()
    }

    // ------------------------------------------------------------------
    // Step 6: Re-propagate world matrices (glbExport.ts line 468)
    // ------------------------------------------------------------------
    skeletonClone.updateMatrixWorld(true)

    // ------------------------------------------------------------------
    // Step 7: Build bones + skeleton carrier
    // ------------------------------------------------------------------
    const boneNames = ['Hips', 'Spine']
    const clonedBones: THREE.Bone[] = []
    for (const name of boneNames) {
      const b = clonedBoneMap.get(name)
      if (b) clonedBones.push(b as THREE.Bone)
    }
    const boneInverses = clonedBones.map((b) => new THREE.Matrix4().copy(b.matrixWorld).invert())
    const skeleton = new THREE.Skeleton(clonedBones, boneInverses)

    const carrierGeo = new THREE.BufferGeometry()
    carrierGeo.setAttribute('position',   new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0], 3))
    carrierGeo.setAttribute('normal',     new THREE.Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1], 3))
    carrierGeo.setAttribute('uv',         new THREE.Float32BufferAttribute([0,0, 1,0, 0.5,1], 2))
    carrierGeo.setAttribute('skinIndex',  new THREE.Uint16BufferAttribute([0,0,0,0, 0,0,0,0, 0,0,0,0], 4))
    carrierGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4))
    carrierGeo.setIndex([0,1,2])
    const foundMesh = new THREE.SkinnedMesh(carrierGeo, new THREE.MeshBasicMaterial())
    foundMesh.name = 'SkeletonCarrier'
    foundMesh.bind(skeleton, new THREE.Matrix4())

    // Add a minimal bit mesh so exportAvatarFBX has geometry to work with
    const bitGeo = new THREE.BufferGeometry()
    bitGeo.setAttribute('position',   new THREE.Float32BufferAttribute([0,0,0, 0.1,0,0, 0,0.1,0], 3))
    bitGeo.setAttribute('normal',     new THREE.Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1], 3))
    bitGeo.setAttribute('uv',         new THREE.Float32BufferAttribute([0,0, 1,0, 0.5,1], 2))
    bitGeo.setAttribute('skinIndex',  new THREE.Uint16BufferAttribute([0,0,0,0, 0,0,0,0, 0,0,0,0], 4))
    bitGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4))
    bitGeo.setIndex([0,1,2])
    const bitMesh = new THREE.SkinnedMesh(bitGeo, new THREE.MeshBasicMaterial())
    bitMesh.name = 'TestBit'
    bitMesh.bind(skeleton, new THREE.Matrix4())

    const formatted: ExportComponent[] = [
      { id: 'skeleton', boneName: null,   mesh: foundMesh, originalName: 'SkeletonCarrier' },
      { id: 'bit-001',  boneName: 'Hips', mesh: bitMesh,   originalName: 'TestBit' },
    ]

    // ------------------------------------------------------------------
    // Step 8: Export FBX
    // ------------------------------------------------------------------
    const blob = exportAvatarFBX(formatted, 'ZUpRotationTest').blob
    const buf = await blob.arrayBuffer()
    pipelineParsed = parseFBX(new Uint8Array(buf))
  })

  it('Hips Lcl Translation Y ≈ 106 cm after Z-up rotation bake (not 1.1 cm)', () => {
    // Without the rotation bake, Hips world Y = 1.11 cm * 0.01 = 0.011 m = 1.1 cm (wrong).
    // With the rotation bake (+90°X applied to Hips local position), the
    // Z-up z=-106.13 cm becomes Y-up y=+106.13 cm → 1.0613 m after scale → 106.13 cm in FBX.
    // In the bone-local architecture, bone positions are now validated via Lcl Translation
    // (not BindPose, which is always identity).
    const lcl = getBoneLclTranslation(pipelineParsed, 'Hips')
    expect(lcl, 'Hips LimbNode must be in parsed FBX').not.toBeNull()
    expect(lcl![1]).toBeGreaterThan(100)     // must be ~106 cm, not 1.1 cm
    expect(lcl![1]).toBeCloseTo(106.13, 0)   // ±0.5 cm tolerance
  })

  it('Hips Lcl Translation Y must not be the broken ~1.1 cm (starburst guard)', () => {
    // Broken value: 1.1 cm (Z-up Hips y=1.11cm × 0.01 scale, without rotation bake).
    // Correct value after full bake: ~106.13 cm. Check via Lcl Translation.
    const lcl = getBoneLclTranslation(pipelineParsed, 'Hips')
    expect(lcl, 'Hips LimbNode must be in parsed FBX').not.toBeNull()
    // Must be far from the broken 1.1 cm value
    expect(Math.abs(lcl![1] - 1.1)).toBeGreaterThan(50)
  })

  it('Hips BindPose rotation is identity after Z-up rotation bake (not Rx(-90°))', () => {
    // Without quaternion.premultiply, Hips world rotation = Rx(-90°).
    // The BindPose matrix diagonal elements [5] and [10] would both be 0
    // (cos(-90°)=0) instead of 1. This causes wrong skinning deformation
    // ("mesh explosion") in Unity Humanoid rig mode.
    const ids = getBoneObjectIds(pipelineParsed)
    const hipsId = ids.get('Hips')
    expect(hipsId, 'Hips must exist in Objects').toBeDefined()
    const bindMat = getBindPoseMat(pipelineParsed, hipsId!)
    expect(bindMat, 'Hips must have a BindPose entry').not.toBeNull()
    // Row-major 4x4: [r00,r01,r02,tx, r10,r11,r12,ty, r20,r21,r22,tz, 0,0,0,1]
    // Identity rotation: diagonal [0],[5],[10] ≈ 1; off-diagonal ≈ 0
    expect(bindMat![0]).toBeCloseTo(1, 1)   // r00 ≈ 1
    expect(bindMat![5]).toBeCloseTo(1, 1)   // r11 ≈ 1 (was ≈0 with wrong Rx(-90°))
    expect(bindMat![10]).toBeCloseTo(1, 1)  // r22 ≈ 1 (was ≈0 with wrong Rx(-90°))
    expect(Math.abs(bindMat![1])).toBeLessThan(0.1)  // r01 ≈ 0
    expect(Math.abs(bindMat![4])).toBeLessThan(0.1)  // r10 ≈ 0
  })

  it('Hips Lcl Translation Y ≈ 106 cm after Z-up rotation bake', () => {
    // 1.0613 m world position → 106.13 cm in FBX (UnitScaleFactor=1, cm units).
    const lcl = getBoneLclTranslation(pipelineParsed, 'Hips')
    expect(lcl, 'Hips LimbNode must be in parsed FBX').not.toBeNull()
    expect(lcl![1]).toBeGreaterThan(100)
    expect(lcl![1]).toBeCloseTo(106.13, 0)  // ±0.5 cm tolerance
  })
})
