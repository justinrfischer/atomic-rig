/**
 * Unit Tests - Mirror Utilities
 * 
 * Tests swapBoneName, mirrorBitData, isLeftBone, isRightBone, isCenterBone,
 * findCommonAncestor, and getBoneSubtree.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock skeleton module with a simplified bone hierarchy
const mockBones: Record<string, { parent: string | null; children: string[]; quaternion: { x: number; y: number; z: number; w: number } }> = {
  Hips: { parent: null, children: ['Spine', 'LeftUpLeg', 'RightUpLeg'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  Spine: { parent: 'Hips', children: ['Spine1'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  Spine1: { parent: 'Spine', children: ['Spine2'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  Spine2: { parent: 'Spine1', children: ['LeftShoulder', 'RightShoulder', 'Neck'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  Neck: { parent: 'Spine2', children: ['Head'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  Head: { parent: 'Neck', children: [], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  LeftShoulder: { parent: 'Spine2', children: ['LeftArm'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  LeftArm: { parent: 'LeftShoulder', children: ['LeftForeArm'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  LeftForeArm: { parent: 'LeftArm', children: ['LeftHand'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  LeftHand: { parent: 'LeftForeArm', children: ['LeftHandIndex1', 'LeftHandThumb1'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  LeftHandIndex1: { parent: 'LeftHand', children: ['LeftHandIndex2'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  LeftHandIndex2: { parent: 'LeftHandIndex1', children: ['LeftHandIndex3'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  LeftHandIndex3: { parent: 'LeftHandIndex2', children: [], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  LeftHandThumb1: { parent: 'LeftHand', children: ['LeftHandThumb2'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  LeftHandThumb2: { parent: 'LeftHandThumb1', children: [], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  RightShoulder: { parent: 'Spine2', children: ['RightArm'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  RightArm: { parent: 'RightShoulder', children: ['RightForeArm'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  RightForeArm: { parent: 'RightArm', children: ['RightHand'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  RightHand: { parent: 'RightForeArm', children: ['RightHandIndex1'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  RightHandIndex1: { parent: 'RightHand', children: [], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  LeftUpLeg: { parent: 'Hips', children: ['LeftLeg'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  LeftLeg: { parent: 'LeftUpLeg', children: ['LeftFoot'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  LeftFoot: { parent: 'LeftLeg', children: [], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  RightUpLeg: { parent: 'Hips', children: ['RightLeg'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  RightLeg: { parent: 'RightUpLeg', children: ['RightFoot'], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
  RightFoot: { parent: 'RightLeg', children: [], quaternion: { x: 0, y: 0, z: 0, w: 1 } },
}

vi.mock('@/lib/skeleton', () => ({
  getBone: (name: string) => mockBones[name] || null,
  hasBone: (name: string) => name in mockBones,
  getActiveSkeleton: () => null,
  getAllBoneNames: () => Object.keys(mockBones),
}))

vi.mock('@/lib/skeletonLoader', () => ({}))

import {
  swapBoneName,
  isLeftBone,
  isRightBone,
  isCenterBone,
  mirrorBitData,
  mirrorTransform,
  findCommonAncestor,
  getBoneSubtree,
  type MirrorDirection,
} from '@/lib/mirrorUtils'

describe('mirrorUtils', () => {
  describe('swapBoneName', () => {
    it('should swap Left to Right', () => {
      expect(swapBoneName('LeftHand', 'leftToRight')).toBe('RightHand')
    })

    it('should swap Right to Left', () => {
      expect(swapBoneName('RightHandIndex1', 'rightToLeft')).toBe('LeftHandIndex1')
    })

    it('should not change center bones', () => {
      expect(swapBoneName('Hips', 'leftToRight')).toBe('Hips')
      expect(swapBoneName('Head', 'rightToLeft')).toBe('Head')
      expect(swapBoneName('Spine', 'leftToRight')).toBe('Spine')
    })

    it('should not swap in wrong direction', () => {
      // LeftHand with rightToLeft should NOT change (only Right→Left)
      expect(swapBoneName('LeftHand', 'rightToLeft')).toBe('LeftHand')
      expect(swapBoneName('RightHand', 'leftToRight')).toBe('RightHand')
    })

    it('should handle compound names', () => {
      expect(swapBoneName('LeftHandIndex3', 'leftToRight')).toBe('RightHandIndex3')
      expect(swapBoneName('RightForeArm', 'rightToLeft')).toBe('LeftForeArm')
    })
  })

  describe('isLeftBone / isRightBone / isCenterBone', () => {
    it('should identify left bones', () => {
      expect(isLeftBone('LeftHand')).toBe(true)
      expect(isLeftBone('LeftHandIndex1')).toBe(true)
      expect(isLeftBone('RightHand')).toBe(false)
      expect(isLeftBone('Head')).toBe(false)
    })

    it('should identify right bones', () => {
      expect(isRightBone('RightHand')).toBe(true)
      expect(isRightBone('RightFoot')).toBe(true)
      expect(isRightBone('LeftHand')).toBe(false)
    })

    it('should identify center bones', () => {
      expect(isCenterBone('Hips')).toBe(true)
      expect(isCenterBone('Spine')).toBe(true)
      expect(isCenterBone('Head')).toBe(true)
      expect(isCenterBone('LeftHand')).toBe(false)
      expect(isCenterBone('RightFoot')).toBe(false)
    })
  })

  describe('mirrorTransform', () => {
    it('should negate X position', () => {
      const transform = {
        position: [0.5, 1.0, 0.3] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
        scale: [1, 1, 1] as [number, number, number],
      }
      const result = mirrorTransform(transform, 'LeftHand', 'RightHand')
      expect(result.position[0]).toBe(-0.5)
      expect(result.position[1]).toBe(1.0)
      expect(result.position[2]).toBe(0.3)
    })

    it('should preserve scale', () => {
      const transform = {
        position: [0, 0, 0] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
        scale: [2, 3, 4] as [number, number, number],
      }
      const result = mirrorTransform(transform, 'LeftHand', 'RightHand')
      expect(result.scale).toEqual([2, 3, 4])
    })

    it('should handle zero position', () => {
      const transform = {
        position: [0, 0, 0] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
        scale: [1, 1, 1] as [number, number, number],
      }
      const result = mirrorTransform(transform, 'LeftHand', 'RightHand')
      // -0 === 0 in JS, but toEqual distinguishes them
      expect(result.position[0]).toBe(-0) // negating 0 gives -0
      expect(result.position[1]).toBe(0)
      expect(result.position[2]).toBe(0)
    })
  })

  describe('mirrorBitData', () => {
    const baseBit = {
      instanceId: 'test-1',
      bitId: 'test-bit',
      jointId: 'LeftHandIndex1',
      transform: {
        position: [0.1, 0.2, 0.3] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
        scale: [1, 1, 1] as [number, number, number],
      },
      material: {
        materialId: 'default',
        colorTint: [1, 1, 1] as [number, number, number],
        roughnessOverride: null,
        emissiveIntensity: 0,
      },
    }

    it('should swap jointId from Left to Right', () => {
      const result = mirrorBitData(baseBit, 'leftToRight')
      expect(result.jointId).toBe('RightHandIndex1')
    })

    it('should negate X position', () => {
      const result = mirrorBitData(baseBit, 'leftToRight')
      expect(result.transform.position[0]).toBe(-0.1)
    })

    it('should preserve all other properties', () => {
      const result = mirrorBitData(baseBit, 'leftToRight')
      expect(result.instanceId).toBe('test-1')
      expect(result.bitId).toBe('test-bit')
      expect(result.material).toEqual(baseBit.material)
    })

    it('should not mutate the original', () => {
      const original = { ...baseBit, transform: { ...baseBit.transform } }
      mirrorBitData(baseBit, 'leftToRight')
      expect(baseBit.jointId).toBe('LeftHandIndex1')
      expect(baseBit.transform.position[0]).toBe(0.1)
    })

    it('should handle center bone (no swap)', () => {
      const centerBit = { ...baseBit, jointId: 'Head' }
      const result = mirrorBitData(centerBit, 'leftToRight')
      expect(result.jointId).toBe('Head')
    })
  })

  describe('findCommonAncestor', () => {
    it('should return null for empty array', () => {
      expect(findCommonAncestor([])).toBeNull()
    })

    it('should return the bone itself for single bone', () => {
      expect(findCommonAncestor(['LeftHand'])).toBe('LeftHand')
    })

    it('should find common ancestor of sibling finger bones', () => {
      const result = findCommonAncestor(['LeftHandIndex1', 'LeftHandThumb1'])
      expect(result).toBe('LeftHand')
    })

    it('should find common ancestor when one is ancestor of another', () => {
      const result = findCommonAncestor(['LeftHand', 'LeftHandIndex2'])
      expect(result).toBe('LeftHand')
    })

    it('should find common ancestor of distant bones', () => {
      const result = findCommonAncestor(['LeftHand', 'Head'])
      expect(result).toBe('Spine2')
    })

    it('should find common ancestor of left and right bones', () => {
      const result = findCommonAncestor(['LeftHand', 'RightHand'])
      expect(result).toBe('Spine2')
    })

    it('should find Hips as root ancestor', () => {
      const result = findCommonAncestor(['LeftFoot', 'Head'])
      expect(result).toBe('Hips')
    })
  })

  describe('getBoneSubtree', () => {
    it('should return single bone for leaf bones', () => {
      const result = getBoneSubtree('LeftHandIndex3')
      expect(result).toEqual(['LeftHandIndex3'])
    })

    it('should return all descendants', () => {
      const result = getBoneSubtree('LeftHandIndex1')
      expect(result).toContain('LeftHandIndex1')
      expect(result).toContain('LeftHandIndex2')
      expect(result).toContain('LeftHandIndex3')
      expect(result).toHaveLength(3)
    })

    it('should include root and all children of LeftHand', () => {
      const result = getBoneSubtree('LeftHand')
      expect(result).toContain('LeftHand')
      expect(result).toContain('LeftHandIndex1')
      expect(result).toContain('LeftHandIndex2')
      expect(result).toContain('LeftHandIndex3')
      expect(result).toContain('LeftHandThumb1')
      expect(result).toContain('LeftHandThumb2')
      expect(result).toHaveLength(6) // LeftHand + 3 index + 2 thumb
    })

    it('should return empty-like for unknown bone', () => {
      const result = getBoneSubtree('UnknownBone')
      expect(result).toEqual(['UnknownBone']) // Still includes the name itself
    })
  })
})
