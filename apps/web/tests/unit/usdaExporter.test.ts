/**
 * Unit Tests — USDA Exporter
 *
 * Tests each helper using synthetic Three.js objects.
 * Modelled after fbxExporter.test.ts: build real THREE objects, call function, assert output.
 */

import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import {
  buildJointPaths,
  formatMatrix4d,
  normalizeSkinWeights,
  extractGeometry,
  extractMaterialData,
  serializeUSDA,
  packUSDZ,
} from '@/lib/usdaExporter'
import type { ExportComponent } from '@/lib/exportFormatter'

// ─── Scene builders ───────────────────────────────────────────────────────────

function makeBoneChain(): THREE.Bone[] {
  const hips  = new THREE.Bone(); hips.name  = 'Hips'
  const spine = new THREE.Bone(); spine.name = 'Spine'
  const chest = new THREE.Bone(); chest.name = 'Chest'
  hips.add(spine); spine.add(chest)
  hips.position.set(0, 1.0, 0)
  spine.position.set(0, 0.15, 0)
  chest.position.set(0, 0.15, 0)
  hips.updateMatrixWorld(true)
  return [hips, spine, chest]
}

function makeSkinnedMesh(bones: THREE.Bone[]): THREE.SkinnedMesh {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',   new THREE.BufferAttribute(new Float32Array([0,0,0, 1,0,0, 0,1,0]), 3))
  geo.setAttribute('normal',     new THREE.BufferAttribute(new Float32Array([0,0,1, 0,0,1, 0,0,1]), 3))
  geo.setAttribute('uv',         new THREE.BufferAttribute(new Float32Array([0,0, 1,0, 0,1]), 2))
  geo.setAttribute('skinIndex',  new THREE.BufferAttribute(new Uint16Array([0,1,0,0, 0,1,0,0, 0,1,0,0]), 4))
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array([0.7,0.3,0,0, 0.7,0.3,0,0, 0.7,0.3,0,0]), 4))
  geo.setIndex([0, 1, 2])
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xff0000 }))
  mesh.bind(new THREE.Skeleton(bones))
  return mesh
}

function makeStaticMesh(): THREE.Mesh {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',   new THREE.BufferAttribute(new Float32Array([0,0,0, 1,0,0, 0,1,0]), 3))
  geo.setAttribute('skinIndex',  new THREE.BufferAttribute(new Uint16Array([0,0,0,0, 0,0,0,0, 0,0,0,0]), 4))
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array([1,0,0,0, 1,0,0,0, 1,0,0,0]), 4))
  geo.setIndex([0, 1, 2])
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial())
}

const asSkeletonComp = (mesh: THREE.SkinnedMesh): ExportComponent =>
  ({ id: 'skeleton', boneName: null, mesh, originalName: 'Skeleton' })
const asMeshComp = (mesh: THREE.Mesh): ExportComponent =>
  ({ id: 'bit-0', boneName: null, mesh, originalName: 'Mesh' })

// ─── buildJointPaths ─────────────────────────────────────────────────────────

describe('buildJointPaths', () => {
  it('returns the root bone name for a single bone', () => {
    const b = new THREE.Bone(); b.name = 'Hips'
    expect(buildJointPaths([b])).toEqual(['Hips'])
  })

  it('builds slash-separated paths for a 3-bone chain', () => {
    expect(buildJointPaths(makeBoneChain())).toEqual([
      'Hips', 'Hips/Spine', 'Hips/Spine/Chest',
    ])
  })

  it('stops climbing at non-Bone parents', () => {
    const root = new THREE.Object3D()
    const hips = new THREE.Bone(); hips.name = 'Hips'
    const spine = new THREE.Bone(); spine.name = 'Spine'
    root.add(hips); hips.add(spine)
    expect(buildJointPaths([hips, spine])).toEqual(['Hips', 'Hips/Spine'])
  })
})

// ─── formatMatrix4d ──────────────────────────────────────────────────────────

describe('formatMatrix4d', () => {
  it('formats identity matrix with correct row tuples', () => {
    const result = formatMatrix4d(new THREE.Matrix4())
    expect(result).toContain('(1, 0, 0, 0)')
    expect(result).toContain('(0, 1, 0, 0)')
    expect(result).toContain('(0, 0, 1, 0)')
    expect(result).toContain('(0, 0, 0, 1)')
  })

  it('places translation in the last row (USD row-major convention)', () => {
    const m = new THREE.Matrix4()
    m.setPosition(1.5, 2, 3)
    // elements[12]=1.5, [13]=2, [14]=3 → last row = (1.5, 2, 3, 1)
    expect(formatMatrix4d(m)).toMatch(/\(1\.5, 2, 3, 1\)/)
  })
})

// ─── normalizeSkinWeights ────────────────────────────────────────────────────

describe('normalizeSkinWeights', () => {
  it('normalizes weights that sum > 1', () => {
    const { weights } = normalizeSkinWeights(
      new Uint16Array([0, 1, 0, 0]),
      new Float32Array([0.6, 0.6, 0, 0]),
    )
    expect(weights[0]).toBeCloseTo(0.5, 5)
    expect(weights[1]).toBeCloseTo(0.5, 5)
  })

  it('passes through already-normalized weights', () => {
    const { weights } = normalizeSkinWeights(
      new Uint16Array([0, 1, 0, 0]),
      new Float32Array([0.7, 0.3, 0, 0]),
    )
    expect(weights[0]).toBeCloseTo(0.7, 5)
    expect(weights[1]).toBeCloseTo(0.3, 5)
  })

  it('upcasts Uint8Array indices to Uint16Array', () => {
    const { indices } = normalizeSkinWeights(
      new Uint8Array([0, 0, 0, 0]),
      new Float32Array([1, 0, 0, 0]),
    )
    expect(indices).toBeInstanceOf(Uint16Array)
  })

  it('pins all-zero weights to first bone', () => {
    const { weights } = normalizeSkinWeights(
      new Uint16Array([0, 0, 0, 0]),
      new Float32Array([0, 0, 0, 0]),
    )
    expect(weights[0]).toBeCloseTo(1.0, 5)
  })
})

// ─── extractGeometry ─────────────────────────────────────────────────────────

describe('extractGeometry', () => {
  it('extracts 3 vertices and 1 triangle from indexed mesh', () => {
    const geo = extractGeometry(makeSkinnedMesh(makeBoneChain()))
    expect(geo.points.length).toBe(9)
    expect(geo.faceVertexCounts).toEqual([3])
    expect(geo.faceVertexIndices).toEqual([0, 1, 2])
  })

  it('skin weights per vertex sum to 1.0', () => {
    const geo = extractGeometry(makeSkinnedMesh(makeBoneChain()))
    for (let i = 0; i < 3; i++) {
      const b = i * 4
      expect(geo.skinWeights[b] + geo.skinWeights[b+1] + geo.skinWeights[b+2] + geo.skinWeights[b+3])
        .toBeCloseTo(1.0, 5)
    }
  })

  it('extracts UVs when present', () => {
    const geo = extractGeometry(makeSkinnedMesh(makeBoneChain()))
    expect(geo.uvs).not.toBeNull()
    expect(geo.uvs!.length).toBe(6) // 3 verts × 2
  })

  it('returns empty groups for single-material mesh', () => {
    expect(extractGeometry(makeStaticMesh()).groups).toEqual([])
  })
})

// ─── extractMaterialData ─────────────────────────────────────────────────────

describe('extractMaterialData', () => {
  it('reads diffuseColor from material.color', () => {
    const { data } = extractMaterialData(
      new THREE.MeshStandardMaterial({ color: new THREE.Color(1, 0, 0) }), 0,
    )
    expect(data.diffuseColor).toEqual([1, 0, 0])
  })

  it('reads roughness and metallic scalars', () => {
    const { data } = extractMaterialData(
      new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.8 }), 0,
    )
    expect(data.roughness).toBeCloseTo(0.3, 5)
    expect(data.metallic).toBeCloseTo(0.8, 5)
  })

  it('computes emissiveColor as emissive × emissiveIntensity', () => {
    const { data } = extractMaterialData(
      new THREE.MeshStandardMaterial({ emissive: new THREE.Color(1, 0.5, 0), emissiveIntensity: 2 }), 0,
    )
    expect(data.emissiveColor[0]).toBeCloseTo(2.0, 5)
    expect(data.emissiveColor[1]).toBeCloseTo(1.0, 5)
  })

  it('reads clearcoat and clearcoatRoughness from MeshPhysicalMaterial', () => {
    const { data } = extractMaterialData(
      new THREE.MeshPhysicalMaterial({ clearcoat: 0.8, clearcoatRoughness: 0.2 }), 0,
    )
    expect(data.clearcoat).toBeCloseTo(0.8, 5)
    expect(data.clearcoatRoughness).toBeCloseTo(0.2, 5)
  })

  it('reads ior from MeshPhysicalMaterial', () => {
    const { data } = extractMaterialData(
      new THREE.MeshPhysicalMaterial({ ior: 1.8 }), 0,
    )
    expect(data.ior).toBeCloseTo(1.8, 5)
  })

  it('returns opacity from transparent material', () => {
    const { data } = extractMaterialData(
      new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.5 }), 0,
    )
    expect(data.opacity).toBeCloseTo(0.5, 5)
  })

  it('defaults opacity to 1 for non-transparent material', () => {
    const { data } = extractMaterialData(new THREE.MeshStandardMaterial(), 0)
    expect(data.opacity).toBeCloseTo(1.0, 5)
  })
})

// ─── serializeUSDA ───────────────────────────────────────────────────────────

describe('serializeUSDA', () => {
  function makeScene() {
    const bones = makeBoneChain()
    const skMesh = makeSkinnedMesh(bones)
    const staticMesh = makeStaticMesh()
    const jointPaths = ['Hips', 'Hips/Spine', 'Hips/Spine/Chest']
    return { skMesh, staticMesh, jointPaths }
  }

  it('starts with the USDA header', () => {
    const { skMesh, staticMesh, jointPaths } = makeScene()
    const { usda } = serializeUSDA(asSkeletonComp(skMesh), [asMeshComp(staticMesh)], jointPaths)
    expect(usda.startsWith('#usda 1.0')).toBe(true)
  })

  it('includes upAxis and metersPerUnit', () => {
    const { skMesh, staticMesh, jointPaths } = makeScene()
    const { usda } = serializeUSDA(asSkeletonComp(skMesh), [asMeshComp(staticMesh)], jointPaths)
    expect(usda).toContain('upAxis = "Y"')
    expect(usda).toContain('metersPerUnit = 1')
  })

  it('contains a SkelRoot prim', () => {
    const { skMesh, staticMesh, jointPaths } = makeScene()
    const { usda } = serializeUSDA(asSkeletonComp(skMesh), [asMeshComp(staticMesh)], jointPaths)
    expect(usda).toContain('def SkelRoot')
  })

  it('contains a Skeleton prim with all joint paths', () => {
    const { skMesh, staticMesh, jointPaths } = makeScene()
    const { usda } = serializeUSDA(asSkeletonComp(skMesh), [asMeshComp(staticMesh)], jointPaths)
    expect(usda).toContain('def Skeleton')
    expect(usda).toContain('"Hips"')
    expect(usda).toContain('"Hips/Spine"')
    expect(usda).toContain('"Hips/Spine/Chest"')
  })

  it('contains a Mesh prim with SkelBindingAPI', () => {
    const { skMesh, staticMesh, jointPaths } = makeScene()
    const { usda } = serializeUSDA(asSkeletonComp(skMesh), [asMeshComp(staticMesh)], jointPaths)
    expect(usda).toContain('def Mesh')
    expect(usda).toContain('SkelBindingAPI')
  })

  it('contains skel:jointIndices and skel:jointWeights', () => {
    const { skMesh, staticMesh, jointPaths } = makeScene()
    const { usda } = serializeUSDA(asSkeletonComp(skMesh), [asMeshComp(staticMesh)], jointPaths)
    expect(usda).toContain('primvars:skel:jointIndices')
    expect(usda).toContain('primvars:skel:jointWeights')
  })

  // ── ORM channel regression tests ───────────────────────────────────────────

  it('roughness texture reads Green channel (outputs:g), not Red', () => {
    // GLTF ORM packs roughness into G and metalness into B.
    // Reading outputs:r gives the AO channel (≈1.0) → max roughness → dark surface.
    const bones = makeBoneChain()
    const skMesh = makeSkinnedMesh(bones)
    const mat = new THREE.MeshStandardMaterial()
    // Attach a dummy texture so the slot is registered
    const tex = new THREE.Texture(); tex.image = {} as unknown as HTMLImageElement
    mat.roughnessMap = tex
    const meshWithMat = makeStaticMesh()
    meshWithMat.material = mat
    const { usda } = serializeUSDA(
      asSkeletonComp(skMesh), [asMeshComp(meshWithMat)], ['Hips', 'Hips/Spine', 'Hips/Spine/Chest'],
    )
    expect(usda).toContain('RoughnessTex.outputs:g')
    expect(usda).not.toContain('RoughnessTex.outputs:r')
    // Also check the declared output on the shader node itself
    expect(usda).toContain('float outputs:g')
  })

  it('metalness texture reads Blue channel (outputs:b), not Red', () => {
    const bones = makeBoneChain()
    const skMesh = makeSkinnedMesh(bones)
    const mat = new THREE.MeshStandardMaterial()
    const tex = new THREE.Texture(); tex.image = {} as unknown as HTMLImageElement
    mat.metalnessMap = tex
    const meshWithMat = makeStaticMesh()
    meshWithMat.material = mat
    const { usda } = serializeUSDA(
      asSkeletonComp(skMesh), [asMeshComp(meshWithMat)], ['Hips', 'Hips/Spine', 'Hips/Spine/Chest'],
    )
    expect(usda).toContain('MetallicTex.outputs:b')
    expect(usda).not.toContain('MetallicTex.outputs:r')
    expect(usda).toContain('float outputs:b')
  })

  it('AO texture still reads Red channel (outputs:r) — R=occlusion in ORM', () => {
    const bones = makeBoneChain()
    const skMesh = makeSkinnedMesh(bones)
    const mat = new THREE.MeshStandardMaterial()
    const tex = new THREE.Texture(); tex.image = {} as unknown as HTMLImageElement
    mat.aoMap = tex
    const meshWithMat = makeStaticMesh()
    meshWithMat.material = mat
    const { usda } = serializeUSDA(
      asSkeletonComp(skMesh), [asMeshComp(meshWithMat)], ['Hips', 'Hips/Spine', 'Hips/Spine/Chest'],
    )
    expect(usda).toContain('AOTex.outputs:r')
  })

  it('assigns unique Mat_N per mesh in multi-mesh export', () => {
    const bones = makeBoneChain()
    const skMesh = makeSkinnedMesh(bones)
    const meshA = makeStaticMesh()
    const meshB = makeStaticMesh()
    meshB.material = new THREE.MeshStandardMaterial({ color: 0x00ff00 })
    const joints = ['Hips', 'Hips/Spine', 'Hips/Spine/Chest']
    const { usda } = serializeUSDA(
      asSkeletonComp(skMesh),
      [asMeshComp(meshA), asMeshComp(meshB)],
      joints,
    )
    expect(usda).toContain('rel material:binding = </Root/Materials/Mat_0>')
    expect(usda).toContain('rel material:binding = </Root/Materials/Mat_1>')
    expect(usda).toContain('def Material "Mat_0"')
    expect(usda).toContain('def Material "Mat_1"')
  })
})

// ─── packUSDZ ────────────────────────────────────────────────────────────────

describe('packUSDZ', () => {
  it('starts with ZIP local file header signature (0x504B0304)', () => {
    const bytes = new Uint8Array(packUSDZ('#usda 1.0\n', []))
    expect(bytes[0]).toBe(0x50)
    expect(bytes[1]).toBe(0x4B)
    expect(bytes[2]).toBe(0x03)
    expect(bytes[3]).toBe(0x04)
  })

  it('places USDA content at a 64-byte aligned offset', () => {
    const content = '#usda 1.0\n'
    const bytes = new Uint8Array(packUSDZ(content, []))
    const needle = new TextEncoder().encode(content)
    let at = -1
    outer: for (let i = 0; i <= bytes.length - needle.length; i++) {
      for (let j = 0; j < needle.length; j++) {
        if (bytes[i + j] !== needle[j]) continue outer
      }
      at = i; break
    }
    expect(at).toBeGreaterThan(0)
    expect(at % 64).toBe(0)
  })

  it('ends with end-of-central-directory signature (0x504B0506)', () => {
    const bytes = new Uint8Array(packUSDZ('#usda 1.0\n', []))
    const n = bytes.length
    expect(bytes[n - 22]).toBe(0x50)
    expect(bytes[n - 21]).toBe(0x4B)
    expect(bytes[n - 20]).toBe(0x05)
    expect(bytes[n - 19]).toBe(0x06)
  })

  it('uses store-only compression (method byte = 0)', () => {
    const buf = packUSDZ('#usda 1.0\n', [])
    expect(new DataView(buf).getUint16(8, true)).toBe(0)
  })
})
