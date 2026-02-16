/**
 * Unit Tests - Bit Collection Schema Validation
 * 
 * Tests the validateBitCollection function for correct
 * error/warning reporting on various input shapes.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock the skeleton module before importing the schema
vi.mock('@/lib/skeleton', () => ({
  hasBone: (name: string) => {
    // Simulate known bones
    const knownBones = new Set([
      'Hips', 'Spine', 'Spine1', 'Spine2', 'Head', 'Neck',
      'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
      'LeftHandThumb1', 'LeftHandThumb2', 'LeftHandThumb3',
      'LeftHandIndex1', 'LeftHandIndex2', 'LeftHandIndex3',
      'LeftHandMiddle1', 'LeftHandMiddle2', 'LeftHandMiddle3',
      'LeftHandRing1', 'LeftHandRing2', 'LeftHandRing3',
      'LeftHandPinky1', 'LeftHandPinky2', 'LeftHandPinky3',
      'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
      'RightHandThumb1', 'RightHandIndex1',
      'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
      'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase',
    ])
    return knownBones.has(name)
  },
  getBone: () => null,
  getActiveSkeleton: () => null,
  getAllBoneNames: () => [],
}))

import {
  validateBitCollection,
  createDefaultBitCollection,
  COLLECTION_CURRENT_VERSION,
  COLLECTION_SUPPORTED_VERSIONS,
  type BitCollectionSchema
} from '@/lib/bitCollectionSchema'

// Helper to create a valid collection object for testing
function makeValidCollection(overrides: Partial<BitCollectionSchema> = {}): BitCollectionSchema {
  return {
    version: '1.0',
    collectionId: 'test-uuid-1234',
    name: 'Test Collection',
    description: 'A test collection',
    skeletonType: 'bipedal_v1',
    rootBone: 'LeftHand',
    bits: [
      {
        instanceId: 'bit-uuid-1',
        bitId: 'sunglasses',
        jointId: 'LeftHandIndex1',
        transform: {
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1]
        },
        material: {
          materialId: 'default',
          colorTint: [1, 1, 1],
          roughnessOverride: null,
          emissiveIntensity: 0
        }
      }
    ],
    tags: ['hand', 'mech'],
    thumbnail: null,
    createdDate: '2025-01-01T00:00:00.000Z',
    lastModified: '2025-01-01T00:00:00.000Z',
    ...overrides
  }
}

describe('bitCollectionSchema', () => {
  describe('COLLECTION_CURRENT_VERSION', () => {
    it('should be 1.0', () => {
      expect(COLLECTION_CURRENT_VERSION).toBe('1.0')
    })

    it('should be in supported versions', () => {
      expect(COLLECTION_SUPPORTED_VERSIONS).toContain(COLLECTION_CURRENT_VERSION)
    })
  })

  describe('validateBitCollection', () => {
    it('should pass for a valid collection', () => {
      const result = validateBitCollection(makeValidCollection())
      expect(result.valid).toBe(true)
      expect(result.errors).toHaveLength(0)
      expect(result.collection).toBeDefined()
    })

    it('should fail if input is null', () => {
      const result = validateBitCollection(null)
      expect(result.valid).toBe(false)
      expect(result.errors).toHaveLength(1)
      expect(result.errors[0].field).toBe('root')
    })

    it('should fail if input is not an object', () => {
      const result = validateBitCollection('string')
      expect(result.valid).toBe(false)
    })

    it('should fail for unsupported version', () => {
      const result = validateBitCollection(makeValidCollection({ version: '99.0' }))
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field === 'version')).toBe(true)
    })

    it('should fail for missing version', () => {
      const data = makeValidCollection()
      delete (data as unknown as Record<string, unknown>).version
      const result = validateBitCollection(data)
      expect(result.valid).toBe(false)
    })

    it('should fail for empty name', () => {
      const result = validateBitCollection(makeValidCollection({ name: '' }))
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field === 'name')).toBe(true)
    })

    it('should fail for missing collectionId', () => {
      const result = validateBitCollection(makeValidCollection({ collectionId: '' }))
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field === 'collectionId')).toBe(true)
    })

    it('should fail for unsupported skeleton type', () => {
      const result = validateBitCollection(makeValidCollection({ skeletonType: 'quadruped_v1' as any }))
      expect(result.valid).toBe(false)
    })

    it('should fail for empty bits array', () => {
      const result = validateBitCollection(makeValidCollection({ bits: [] }))
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field === 'bits')).toBe(true)
    })

    it('should warn for unknown rootBone', () => {
      const result = validateBitCollection(makeValidCollection({ rootBone: 'UnknownBone99' }))
      // rootBone warning doesn't fail validation
      expect(result.warnings.some(w => w.field === 'rootBone')).toBe(true)
    })

    it('should warn for unknown jointId on a bit', () => {
      const collection = makeValidCollection()
      collection.bits[0].jointId = 'FakeJoint'
      const result = validateBitCollection(collection)
      // Warnings, not errors
      expect(result.warnings.some(w => w.field.includes('jointId'))).toBe(true)
    })

    it('should fail for invalid transform (non-numeric values)', () => {
      const collection = makeValidCollection()
      collection.bits[0].transform.position = ['a', 'b', 'c'] as any
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field.includes('position'))).toBe(true)
    })

    it('should fail for transform with wrong length', () => {
      const collection = makeValidCollection()
      collection.bits[0].transform.scale = [1, 1] as any
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
    })

    it('should fail for non-array tags', () => {
      const result = validateBitCollection(makeValidCollection({ tags: 'not-array' as any }))
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field === 'tags')).toBe(true)
    })

    it('should fail for non-string tags', () => {
      const result = validateBitCollection(makeValidCollection({ tags: [123, null] as any }))
      expect(result.valid).toBe(false)
    })

    it('should fail for missing timestamps', () => {
      const data = makeValidCollection() as unknown as Record<string, unknown>
      delete data.createdDate
      const result = validateBitCollection(data)
      expect(result.valid).toBe(false)
    })

    it('should pass with null thumbnail', () => {
      const result = validateBitCollection(makeValidCollection({ thumbnail: null }))
      expect(result.valid).toBe(true)
    })

    it('should pass with string thumbnail', () => {
      const result = validateBitCollection(makeValidCollection({ thumbnail: 'data:image/png;base64,...' }))
      expect(result.valid).toBe(true)
    })

    it('should fail for numeric thumbnail', () => {
      const result = validateBitCollection(makeValidCollection({ thumbnail: 42 as any }))
      expect(result.valid).toBe(false)
    })

    it('should validate multiple bits', () => {
      const collection = makeValidCollection()
      collection.bits.push({
        instanceId: 'bit-uuid-2',
        bitId: 'armor_plate',
        jointId: 'LeftHandMiddle1',
        transform: { position: [0.1, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        material: { materialId: 'steel', colorTint: [0.5, 0.5, 0.5], roughnessOverride: 0.3, emissiveIntensity: 0 }
      })
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(true)
    })

    it('should report both errors and warnings', () => {
      const collection = makeValidCollection()
      // Warning: unknown jointId
      collection.bits[0].jointId = 'FakeJoint'
      // Error: missing material
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = null
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.length).toBeGreaterThan(0)
      expect(result.warnings.length).toBeGreaterThan(0)
    })
  })

  describe('createDefaultBitCollection', () => {
    it('should create with current version', () => {
      const c = createDefaultBitCollection()
      expect(c.version).toBe(COLLECTION_CURRENT_VERSION)
    })

    it('should use provided name', () => {
      const c = createDefaultBitCollection('My Collection')
      expect(c.name).toBe('My Collection')
    })

    it('should have empty bits array', () => {
      const c = createDefaultBitCollection()
      expect(c.bits).toEqual([])
    })

    it('should have bipedal_v1 skeleton type', () => {
      const c = createDefaultBitCollection()
      expect(c.skeletonType).toBe('bipedal_v1')
    })

    it('should have valid ISO timestamps', () => {
      const c = createDefaultBitCollection()
      expect(() => new Date(c.createdDate)).not.toThrow()
      expect(() => new Date(c.lastModified)).not.toThrow()
    })
  })
})
