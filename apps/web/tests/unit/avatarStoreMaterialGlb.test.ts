import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase', () => ({
  supabase: {},
  getSupabaseAdmin: () => ({}),
}))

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

vi.mock('@/lib/bitCatalog', () => ({
  getBit: vi.fn(),
  loadCustomBits: vi.fn(),
  getCategoryDefaultMaterial: vi.fn(() => undefined),
}))

vi.mock('@/lib/avatarSerializer', () => ({
  serializeAvatar: vi.fn(() => ({ bits: [], avatarId: 'a', name: 'A', lastModified: '', createdDate: '' })),
  deserializeAvatar: vi.fn(),
}))

import { useAvatarStore } from '@/lib/avatarStore'
import type { MaterialChannels } from '@/lib/materialTypes'
import { defaultChannels } from '@/lib/materialTypes'

function makeInstance(overrides: Partial<ReturnType<typeof useAvatarStore.getState>['placedBits'][0]> = {}) {
  return {
    id: 'inst-1',
    bitId: 'bit-1',
    jointId: 'Head',
    transform: { position: [0, 0, 0] as [number,number,number], rotation: [0, 0, 0] as [number,number,number], scale: [1, 1, 1] as [number,number,number] },
    material: defaultChannels(null),
    ...overrides,
  }
}

describe('setBitMaterialFromGlb', () => {
  beforeEach(() => {
    useAvatarStore.setState({ placedBits: [makeInstance()], isDirty: false })
  })

  it('sets material on the matching instance', () => {
    const channels: MaterialChannels = {
      ...defaultChannels(null),
      roughness: { value: 0.9 },
    }
    useAvatarStore.getState().setBitMaterialFromGlb('inst-1', channels)
    const inst = useAvatarStore.getState().placedBits.find(b => b.id === 'inst-1')!
    expect(inst.material.roughness.value).toBe(0.9)
  })

  it('sets materialLoadedFromGlb to true', () => {
    const channels = defaultChannels(null)
    useAvatarStore.getState().setBitMaterialFromGlb('inst-1', channels)
    const inst = useAvatarStore.getState().placedBits.find(b => b.id === 'inst-1')!
    expect(inst.materialLoadedFromGlb).toBe(true)
  })

  it('does not push an undo history entry', () => {
    const historyBefore = useAvatarStore.getState().history
    useAvatarStore.getState().setBitMaterialFromGlb('inst-1', defaultChannels(null))
    const historyAfter = useAvatarStore.getState().history
    expect(historyAfter).toEqual(historyBefore)
  })

  it('does not mark the avatar as dirty', () => {
    useAvatarStore.getState().setBitMaterialFromGlb('inst-1', defaultChannels(null))
    expect(useAvatarStore.getState().isDirty).toBe(false)
  })

  it('is a no-op for unknown instance ids', () => {
    const before = useAvatarStore.getState().placedBits[0].material
    useAvatarStore.getState().setBitMaterialFromGlb('unknown-id', defaultChannels(null))
    const after = useAvatarStore.getState().placedBits[0].material
    expect(after).toEqual(before)
  })
})

describe('updateBitMaterialChannels', () => {
  beforeEach(() => {
    useAvatarStore.setState({ placedBits: [makeInstance()], isDirty: false })
  })

  it('sets materialLoadedFromGlb to true to guard against edit-during-fetch race', () => {
    useAvatarStore.getState().updateBitMaterialChannels('inst-1', { roughness: { value: 0.3 } })
    const inst = useAvatarStore.getState().placedBits.find(b => b.id === 'inst-1')!
    expect(inst.materialLoadedFromGlb).toBe(true)
  })
})
