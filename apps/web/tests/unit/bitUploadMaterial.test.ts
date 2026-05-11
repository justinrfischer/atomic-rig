import { describe, it, expect, beforeAll, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { readMaterialFromGlb } from '@/lib/bitUpload'

// bitUpload.ts imports supabase which requires env vars — mock it out
vi.mock('@/lib/supabase', () => ({
  supabase: {},
  getSupabaseAdmin: vi.fn(),
}))

// Build a minimal GLB from a scene with a known MeshPhysicalMaterial.
// GLTFExporter in jsdom writes a binary GLB; GLTFLoader in readMaterialFromGlb parses it back.
async function makeTestGlb(overrides: Partial<{
  roughness: number
  metalness: number
  color: THREE.ColorRepresentation
  emissive: THREE.ColorRepresentation
  emissiveIntensity: number
}> = {}): Promise<ArrayBuffer> {
  const scene = new THREE.Scene()
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  const material = new THREE.MeshPhysicalMaterial({
    roughness: overrides.roughness ?? 0.5,
    metalness: overrides.metalness ?? 0.0,
    color: overrides.color ?? 0xffffff,
    emissive: overrides.emissive ?? 0x000000,
    emissiveIntensity: overrides.emissiveIntensity ?? 0,
  })
  scene.add(new THREE.Mesh(geometry, material))
  return new Promise((resolve, reject) => {
    new GLTFExporter().parse(
      scene,
      (result) =>
        resolve(
          result instanceof ArrayBuffer
            ? result
            : new TextEncoder().encode(JSON.stringify(result)).buffer,
        ),
      reject,
      { binary: true },
    )
  })
}

describe('readMaterialFromGlb', () => {
  let glb075: ArrayBuffer
  let glbEmissive: ArrayBuffer

  beforeAll(async () => {
    glb075 = await makeTestGlb({ roughness: 0.75, metalness: 0.25 })
    glbEmissive = await makeTestGlb({
      roughness: 1.0,
      emissive: new THREE.Color(1, 0, 0),
      emissiveIntensity: 2.5,
    })
  })

  it('reads roughness and metalness from the GLB', async () => {
    const ch = await readMaterialFromGlb(glb075)
    expect(ch.roughness.value).toBeCloseTo(0.75, 2)
    expect(ch.metalness.value).toBeCloseTo(0.25, 2)
  })

  it('reads albedo color from the GLB', async () => {
    const buf = await makeTestGlb({ color: new THREE.Color(0.2, 0.4, 0.6) })
    const ch = await readMaterialFromGlb(buf)
    expect(ch.albedo.color[0]).toBeCloseTo(0.2, 2)
    expect(ch.albedo.color[1]).toBeCloseTo(0.4, 2)
    expect(ch.albedo.color[2]).toBeCloseTo(0.6, 2)
  })

  it('reads emission color and intensity from the GLB', async () => {
    const ch = await readMaterialFromGlb(glbEmissive)
    expect(ch.emission.color[0]).toBeCloseTo(1, 2)
    expect(ch.emission.color[1]).toBeCloseTo(0, 2)
    expect(ch.emission.color[2]).toBeCloseTo(0, 2)
    expect(ch.emission.intensity).toBeCloseTo(2.5, 2)
  })

  it('sets presetId to null', async () => {
    const ch = await readMaterialFromGlb(glb075)
    expect(ch.presetId).toBeNull()
  })

  it('falls back to defaultChannels when buffer has no mesh', async () => {
    // Empty scene GLB — no meshes
    const emptyScene = new THREE.Scene()
    const emptyBuf = await new Promise<ArrayBuffer>((resolve, reject) =>
      new GLTFExporter().parse(emptyScene, (r) =>
        resolve(r instanceof ArrayBuffer ? r : new TextEncoder().encode(JSON.stringify(r)).buffer),
        reject, { binary: true })
    )
    const ch = await readMaterialFromGlb(emptyBuf)
    expect(ch.roughness.value).toBe(0.5)
    expect(ch.metalness.value).toBe(0.0)
    expect(ch.presetId).toBeNull()
  })
})
