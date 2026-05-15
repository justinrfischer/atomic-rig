/**
 * Regression test for: when a custom bit is selected in the editor,
 * MaterialEditor must fetch its GLB, read the baked material channels
 * (e.g. roughness=0.75), and call setBitMaterialFromGlb with those
 * channels — not the default roughness=0.5 fallback.
 *
 * This test mocks getBit to return a signed-URL-style modelPath,
 * intercepts fetch to return a synthetic GLB ArrayBuffer, and mocks
 * readMaterialFromGlb to return roughness=0.75. The component is rendered
 * with a fresh BitInstance and we assert setBitMaterialFromGlb is called
 * with the readback channels.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, waitFor, cleanup } from '@testing-library/react'
import React from 'react'
import type { BitInstance } from '@/lib/avatarStore'
import { defaultChannels, type MaterialChannels } from '@/lib/materialTypes'

// ─── Heavy deps that MaterialEditor pulls in via avatarStore ─────────────────
vi.mock('@sentry/nextjs', () => ({ addBreadcrumb: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {}, getSupabaseAdmin: () => ({}) }))
vi.mock('@/lib/skeleton', () => ({
  getBone: () => null,
  getBoneObject: () => null,
  hasBone: () => false,
  getActiveSkeleton: () => null,
  getAllBoneNames: () => [],
}))
vi.mock('@/lib/skeletonLoader', () => ({}))
vi.mock('@/lib/mirrorUtils', () => ({
  swapBoneName: (n: string) => n,
  mirrorBitData: (b: unknown) => b,
  getBoneSubtree: () => [],
  isLeftBone: () => false,
  isRightBone: () => false,
  isCenterBone: () => true,
}))
vi.mock('@/lib/avatarSerializer', () => ({
  serializeAvatar: vi.fn(() => ({ bits: [], avatarId: 'a', name: 'A', lastModified: '', createdDate: '' })),
  deserializeAvatar: vi.fn(),
}))

// ─── getBit mock — returns a modelPath like a signed URL ────────────────────
const mockGetBit = vi.fn()
vi.mock('@/lib/bitCatalog', () => ({
  getBit: (...args: unknown[]) => mockGetBit(...args),
  loadCustomBits: vi.fn(),
  getCategoryDefaultMaterial: vi.fn(() => undefined),
}))

// ─── readMaterialFromGlb mock — returns the "baked" channels ───────────────
const mockReadMaterialFromGlb = vi.fn()
vi.mock('@/lib/bitUpload', () => ({
  readMaterialFromGlb: (...args: unknown[]) => mockReadMaterialFromGlb(...args),
  setDefaultMaterial: vi.fn(),
}))

// ─── Subcomponents — render-only stubs so we don't pull in NumberInput etc. ─
vi.mock('@/components/editor/MaterialChannelRow', () => ({
  default: () => null,
}))
vi.mock('@/components/editor/ProceduralMapSlot', () => ({
  default: () => null,
}))
vi.mock('@/lib/materials', () => ({
  getAllMaterials: () => [],
  getMaterialsByCategory: () => [],
}))

// ─── avatarStore mock — capture setBitMaterialFromGlb calls ─────────────────
// NOTE: vi.mock factories are hoisted above top-level variables — declare any
// captured refs INSIDE the factory and expose them via the mocked module.
vi.mock('@/lib/avatarStore', async () => {
  const setBitMaterialFromGlb = (await import('vitest')).vi.fn()
  const placedBitsRef: { current: unknown[] } = { current: [] }
  const storeApi = {
    updateBitMaterial: (await import('vitest')).vi.fn(),
    updateBitMaterialChannels: (await import('vitest')).vi.fn(),
    saveCustomMaterial: (await import('vitest')).vi.fn(),
    deleteCustomMaterial: (await import('vitest')).vi.fn(),
    applyCustomMaterial: (await import('vitest')).vi.fn(),
    savedMaterials: [],
    setBitMaterialFromGlb,
    get placedBits() {
      return placedBitsRef.current
    },
  }
  const useAvatarStore = Object.assign(
    (selector?: (s: unknown) => unknown) => (selector ? selector(storeApi) : storeApi),
    { getState: () => storeApi },
  )
  return {
    useAvatarStore,
    __setBitMaterialFromGlb: setBitMaterialFromGlb,
    __placedBitsRef: placedBitsRef,
  }
})

// Pull captured refs back out of the mocked module so tests can drive them.
import * as avatarStoreMock from '@/lib/avatarStore'
const setBitMaterialFromGlb = (avatarStoreMock as unknown as {
  __setBitMaterialFromGlb: ReturnType<typeof vi.fn>
}).__setBitMaterialFromGlb
const placedBitsRef = (avatarStoreMock as unknown as {
  __placedBitsRef: { current: BitInstance[] }
}).__placedBitsRef

// Imports must come AFTER the mocks (and after the captured-ref import above)
import MaterialEditor from '@/components/editor/MaterialEditor'
import { _clearGlbCacheForTests } from '@/lib/glbCache'

function makeInstance(): BitInstance {
  return {
    id: 'inst-1',
    bitId: 'bit-1',
    jointId: 'Hips',
    transform: {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    },
    material: defaultChannels(null),
    // materialLoadedFromGlb intentionally undefined — fresh placement
  } as BitInstance
}

describe('MaterialEditor GLB readback', () => {
  beforeEach(() => {
    mockGetBit.mockReset()
    mockReadMaterialFromGlb.mockReset()
    setBitMaterialFromGlb.mockReset()
    placedBitsRef.current = []
    _clearGlbCacheForTests()
  })
  afterEach(() => cleanup())

  it('reads roughness=0.75 from the GLB and writes it to the store', async () => {
    const inst = makeInstance()
    placedBitsRef.current = [inst]

    mockGetBit.mockReturnValue({
      id: 'bit-1',
      name: 'Squatch Segment',
      modelPath: 'https://example.supabase.co/storage/v1/object/sign/bits/sig.glb',
      category: 'details',
    })

    // Synthetic GLB ArrayBuffer — content doesn't matter because readMaterialFromGlb is mocked
    const fakeGlb = new ArrayBuffer(8)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: () => Promise.resolve(fakeGlb),
    })
    vi.stubGlobal('fetch', fetchMock)

    const channels: MaterialChannels = {
      ...defaultChannels('default'),  // readMaterialFromGlb always returns presetId:'default'
      roughness: { value: 0.75 },
    }
    mockReadMaterialFromGlb.mockResolvedValue(channels)

    render(<MaterialEditor instance={inst} />)

    await waitFor(() => {
      expect(setBitMaterialFromGlb).toHaveBeenCalled()
    })

    const [calledInstanceId, calledChannels] = setBitMaterialFromGlb.mock.calls[0]
    expect(calledInstanceId).toBe('inst-1')
    expect(calledChannels.roughness.value).toBeCloseTo(0.75, 5)
    // presetId must be 'default' so BitModel uses the original embedded GLB material
    // (Branch 1 = restore original glTF materials including textures).
    // presetId:null would trigger Branch 2 (new white MeshPhysicalMaterial, losing textures).
    expect(calledChannels.presetId).toBe('default')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.supabase.co/storage/v1/object/sign/bits/sig.glb',
    )
  })

  it('does NOT swallow a non-OK fetch as a successful readback', async () => {
    // This guards the r.ok check: a 403 returning HTML must NOT be parsed
    // as a GLB. Either it throws into .catch (writing the existing material
    // as fallback) or it never calls readMaterialFromGlb. It must never end
    // up writing arbitrary readMaterialFromGlb output from a bad response.
    const inst = makeInstance()
    placedBitsRef.current = [inst]

    mockGetBit.mockReturnValue({
      id: 'bit-1',
      name: 'Squatch Segment',
      modelPath: 'https://example.supabase.co/storage/v1/object/sign/bits/expired.glb',
    })

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      arrayBuffer: () =>
        Promise.resolve(new TextEncoder().encode('<html>403</html>').buffer as ArrayBuffer),
    })
    vi.stubGlobal('fetch', fetchMock)

    // If reached, the mock would falsely return roughness=0.75 — we assert it isn't called.
    mockReadMaterialFromGlb.mockResolvedValue({
      ...defaultChannels(null),
      roughness: { value: 0.75 },
    })

    render(<MaterialEditor instance={inst} />)

    await waitFor(() => {
      expect(setBitMaterialFromGlb).toHaveBeenCalled()
    })

    // readMaterialFromGlb must NOT have been called with HTML
    expect(mockReadMaterialFromGlb).not.toHaveBeenCalled()
    // Fallback path: writes back the existing (default) material
    const [, calledChannels] = setBitMaterialFromGlb.mock.calls[0]
    expect(calledChannels.roughness.value).toBeCloseTo(0.5, 5)
  })

  it('falls back gracefully when modelPath is empty', async () => {
    const inst = makeInstance()
    placedBitsRef.current = [inst]
    mockGetBit.mockReturnValue({ id: 'bit-1', modelPath: '' })

    render(<MaterialEditor instance={inst} />)

    await waitFor(() => {
      expect(setBitMaterialFromGlb).toHaveBeenCalledWith('inst-1', inst.material)
    })
  })
})
