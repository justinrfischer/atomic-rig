import { describe, it, expect, beforeAll, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { readMaterialFromGlb, setDefaultMaterial } from '@/lib/bitUpload'
import type { MaterialChannels } from '@/lib/materialTypes'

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

  it('sets presetId to default so BitModel preserves original embedded GLB materials', async () => {
    // presetId:'default' tells BitModel to use Branch 1 (restore original glTF materials),
    // which preserves embedded textures and appearance. presetId:null would trigger Branch 2
    // (create new MeshPhysicalMaterial from flat channels), losing textures and showing white.
    const ch = await readMaterialFromGlb(glb075)
    expect(ch.presetId).toBe('default')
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
    expect(ch.presetId).toBe('default')
  })
})

describe('setDefaultMaterial + readMaterialFromGlb round-trip', () => {
  it('round-trips roughness, metalness, and albedo color', async () => {
    const base = await makeTestGlb()
    const input: MaterialChannels = {
      albedo: { color: [0.3, 0.5, 0.8] },
      roughness: { value: 0.9 },
      metalness: { value: 0.6 },
      normal: { scale: 1.0 },
      ao: { intensity: 1.0 },
      emission: { color: [1, 1, 1], intensity: 0 },
      presetId: null,
    }
    const written = await setDefaultMaterial(base, input)
    const ch = await readMaterialFromGlb(written)
    expect(ch.roughness.value).toBeCloseTo(0.9, 2)
    expect(ch.metalness.value).toBeCloseTo(0.6, 2)
    expect(ch.albedo.color[0]).toBeCloseTo(0.3, 2)
    expect(ch.albedo.color[1]).toBeCloseTo(0.5, 2)
    expect(ch.albedo.color[2]).toBeCloseTo(0.8, 2)
  })

  it('round-trips emission color and intensity', async () => {
    const base = await makeTestGlb()
    const input: MaterialChannels = {
      albedo: { color: [1, 1, 1] },
      roughness: { value: 0.5 },
      metalness: { value: 0.0 },
      normal: { scale: 1.0 },
      ao: { intensity: 1.0 },
      emission: { color: [0, 1, 0], intensity: 3.0 },
      presetId: null,
    }
    const written = await setDefaultMaterial(base, input)
    const ch = await readMaterialFromGlb(written)
    expect(ch.emission.color[1]).toBeCloseTo(1, 2)
    expect(ch.emission.intensity).toBeCloseTo(3.0, 2)
  })

  it('round-trips clearcoat when set', async () => {
    const base = await makeTestGlb()
    const input: MaterialChannels = {
      albedo: { color: [1, 1, 1] },
      roughness: { value: 0.5 },
      metalness: { value: 0.0 },
      normal: { scale: 1.0 },
      ao: { intensity: 1.0 },
      emission: { color: [1, 1, 1], intensity: 0 },
      clearcoat: { value: 0.8, roughness: 0.3 },
      presetId: null,
    }
    const written = await setDefaultMaterial(base, input)
    const ch = await readMaterialFromGlb(written)
    expect(ch.clearcoat?.value).toBeCloseTo(0.8, 2)
    expect(ch.clearcoat?.roughness).toBeCloseTo(0.3, 2)
  })

  it('round-trips transmission when set', async () => {
    const base = await makeTestGlb()
    const input: MaterialChannels = {
      albedo: { color: [1, 1, 1] },
      roughness: { value: 0.5 },
      metalness: { value: 0.0 },
      normal: { scale: 1.0 },
      ao: { intensity: 1.0 },
      emission: { color: [1, 1, 1], intensity: 0 },
      transmission: { value: 0.9, ior: 1.45, thickness: 1.0 },
      presetId: null,
    }
    const written = await setDefaultMaterial(base, input)
    const ch = await readMaterialFromGlb(written)
    expect(ch.transmission?.value).toBeCloseTo(0.9, 2)
    expect(ch.transmission?.ior).toBeCloseTo(1.45, 2)
    expect(ch.transmission?.thickness).toBeCloseTo(1.0, 2)
  })

  it('round-trips iridescence when set', async () => {
    const base = await makeTestGlb()
    const input: MaterialChannels = {
      albedo: { color: [1, 1, 1] },
      roughness: { value: 0.5 },
      metalness: { value: 0.0 },
      normal: { scale: 1.0 },
      ao: { intensity: 1.0 },
      emission: { color: [1, 1, 1], intensity: 0 },
      iridescence: { value: 0.7, ior: 1.8 },
      presetId: null,
    }
    const written = await setDefaultMaterial(base, input)
    const ch = await readMaterialFromGlb(written)
    expect(ch.iridescence?.value).toBeCloseTo(0.7, 2)
    expect(ch.iridescence?.ior).toBeCloseTo(1.8, 2)
  })

  it('round-trips sheen when set', async () => {
    const base = await makeTestGlb()
    const input: MaterialChannels = {
      albedo: { color: [1, 1, 1] },
      roughness: { value: 0.5 },
      metalness: { value: 0.0 },
      normal: { scale: 1.0 },
      ao: { intensity: 1.0 },
      emission: { color: [1, 1, 1], intensity: 0 },
      sheen: { color: [0.8, 0.2, 0.5], roughness: 0.4 },
      presetId: null,
    }
    const written = await setDefaultMaterial(base, input)
    const ch = await readMaterialFromGlb(written)
    expect(ch.sheen?.color[0]).toBeCloseTo(0.8, 2)
    expect(ch.sheen?.color[1]).toBeCloseTo(0.2, 2)
    expect(ch.sheen?.color[2]).toBeCloseTo(0.5, 2)
    expect(ch.sheen?.roughness).toBeCloseTo(0.4, 2)
  })
})
