/**
 * Unit Tests — avatarStore.updateBitTransform (batch transform action)
 *
 * Regression test for the Clerk HTTP 429 "Too Many Requests" issue caused by
 * calling updateBitPosition / updateBitRotation / updateBitScale as three
 * separate Zustand set() calls on every drag-frame, producing three subscriber
 * notifications per frame (≈180/s at 60 fps) which cascaded into enough
 * React re-renders to overwhelm Clerk's JWT-refresh rate limit.
 *
 * Fix: updateBitTransform() updates all three fields in one set() call
 * → exactly one subscriber notification per drag-frame.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// ── Dependencies that avatarStore.ts imports need mocking ─────────────────────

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

vi.mock('@/lib/historyManager', () => {
  const state = { past: [], future: [], maxSize: 50 }
  return {
    createHistoryManager: () => ({ ...state }),
    recordAction: (_h: unknown, _t: unknown, _b: unknown, _a: unknown) => ({ ...state }),
    undo: (_h: unknown) => ({ history: { ...state }, newState: null }),
    redo: (_h: unknown) => ({ history: { ...state }, newState: null }),
    canUndo: () => false,
    canRedo: () => false,
    clearHistory: (_h: unknown) => ({ ...state }),
  }
})

vi.mock('three', () => ({
  Vector3: class {
    x = 0; y = 0; z = 0
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z }
    set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this }
  },
  Object3D: class {},
}))

// ── Helpers ───────────────────────────────────────────────────────────────────

import { useAvatarStore } from '@/lib/avatarStore'
import type { BitInstance } from '@/lib/avatarStore'

/** Minimal valid BitInstance for testing. */
function makeBit(id: string): BitInstance {
  return {
    id,
    bitId: 'test-bit',
    jointId: 'Head',
    transform: {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    },
    material: undefined as any,
    isDirty: false,
  }
}

/** Reset the store to a known state before each test. */
function seedStore(bits: BitInstance[]) {
  useAvatarStore.setState({
    placedBits: bits,
    isDirty: false,
  })
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('updateBitTransform — batched store action', () => {
  beforeEach(() => {
    const bit = makeBit('bit-1')
    seedStore([bit])
  })

  it('updates position, rotation, and scale in one call', () => {
    const pos: [number, number, number] = [1, 2, 3]
    const rot: [number, number, number] = [0.1, 0.2, 0.3]
    const scl: [number, number, number] = [1.5, 1.5, 1.5]

    useAvatarStore.getState().updateBitTransform('bit-1', pos, rot, scl)

    const bit = useAvatarStore.getState().placedBits.find((b) => b.id === 'bit-1')!
    expect(bit.transform.position).toEqual(pos)
    expect(bit.transform.rotation).toEqual(rot)
    expect(bit.transform.scale).toEqual(scl)
  })

  it('marks the avatar dirty after update', () => {
    useAvatarStore.getState().updateBitTransform(
      'bit-1',
      [1, 0, 0],
      [0, 0, 0],
      [1, 1, 1],
    )
    expect(useAvatarStore.getState().isDirty).toBe(true)
  })

  it('clears the bit-level isDirty flag after update', () => {
    // Seed with a dirty bit (needs world-to-local recalculation)
    const dirtyBit = { ...makeBit('bit-1'), isDirty: true }
    seedStore([dirtyBit])

    useAvatarStore.getState().updateBitTransform(
      'bit-1',
      [0, 0, 0],
      [0, 0, 0],
      [1, 1, 1],
    )

    const bit = useAvatarStore.getState().placedBits.find((b) => b.id === 'bit-1')!
    expect(bit.isDirty).toBe(false)
  })

  it('does not mutate other bits in placedBits', () => {
    const bit2 = makeBit('bit-2')
    seedStore([makeBit('bit-1'), bit2])

    useAvatarStore.getState().updateBitTransform(
      'bit-1',
      [9, 9, 9],
      [0, 0, 0],
      [1, 1, 1],
    )

    const unchanged = useAvatarStore.getState().placedBits.find((b) => b.id === 'bit-2')!
    expect(unchanged.transform.position).toEqual([0, 0, 0])
  })

  // ── Core regression: single subscriber notification ───────────────────────

  it('triggers the store subscriber ONCE (vs 3× for individual calls)', () => {
    const calls: number[] = []
    // Zustand's subscribe fires once per set() call regardless of what changed.
    // Use standard form (no selector) and compare placedBits reference manually.
    let prevBits = useAvatarStore.getState().placedBits
    const unsubscribe = useAvatarStore.subscribe((state) => {
      if (state.placedBits !== prevBits) {
        calls.push(Date.now())
        prevBits = state.placedBits
      }
    })

    try {
      // Batched path — should fire subscriber exactly once.
      useAvatarStore.getState().updateBitTransform(
        'bit-1',
        [1, 0, 0],
        [0, 0, 0],
        [1, 1, 1],
      )
      const batchedCount = calls.length

      // Reset
      calls.length = 0
      seedStore([makeBit('bit-1')])
      prevBits = useAvatarStore.getState().placedBits
      calls.length = 0

      // Individual path — each set() notifies separately.
      useAvatarStore.getState().updateBitPosition('bit-1', [1, 0, 0])
      useAvatarStore.getState().updateBitRotation('bit-1', [0, 0, 0])
      useAvatarStore.getState().updateBitScale('bit-1', [1, 1, 1])
      const individualCount = calls.length

      expect(batchedCount).toBe(1)
      // Individual calls produce more notifications (≥2, typically 3).
      expect(individualCount).toBeGreaterThanOrEqual(2)
    } finally {
      unsubscribe()
    }
  })
})

// ── RAF throttle helper (pure-logic subset) ───────────────────────────────────

describe('rAF throttle guard logic', () => {
  it('skips a second call when a frame is already pending', () => {
    // Simplified version of the rafPendingRef guard in TransformableBit.handleChange
    let rafId: number | null = null
    const calls: string[] = []

    const handleChange = (label: string) => {
      if (rafId !== null) return          // throttle guard
      rafId = 1                           // "schedule" a frame
      calls.push(label)
    }

    handleChange('frame-1-event-a')      // should fire
    handleChange('frame-1-event-b')      // should be dropped (rafId set)
    handleChange('frame-1-event-c')      // should be dropped

    expect(calls).toEqual(['frame-1-event-a'])

    // Simulate rAF callback running: clear the id and allow next frame
    rafId = null

    handleChange('frame-2-event-a')      // should fire
    expect(calls).toEqual(['frame-1-event-a', 'frame-2-event-a'])
  })
})
