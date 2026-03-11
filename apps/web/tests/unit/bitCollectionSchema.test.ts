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
import { defaultChannels } from '@/lib/materialTypes'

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
        material: defaultChannels('default')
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
        material: defaultChannels('steel')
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

    // ─── Material channel validation ──────────────────────────────────────────

    it('should pass with a valid MaterialChannels material', () => {
      const result = validateBitCollection(makeValidCollection())
      expect(result.valid).toBe(true)
      expect(result.errors.filter(e => e.field.includes('.material'))).toHaveLength(0)
    })

    it('should reject raw null material on a bit', () => {
      const collection = makeValidCollection()
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = null
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field.includes('.material') && !e.field.includes('.'))).toBeFalsy()
      expect(result.errors.some(e => e.field === 'bits[0].material')).toBe(true)
    })

    it('should reject legacy material format (materialId/colorTint) with clear error', () => {
      const collection = makeValidCollection()
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = {
        materialId: 'default',
        colorTint: [1, 1, 1],
        roughnessOverride: null,
        emissiveIntensity: 0
      }
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      const materialError = result.errors.find(e => e.field === 'bits[0].material')
      expect(materialError).toBeDefined()
      expect(materialError!.message).toMatch(/legacy format/i)
    })

    it('should fail when albedo is missing', () => {
      const collection = makeValidCollection()
      const mat = { ...collection.bits[0].material } as Record<string, unknown>
      delete mat.albedo
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = mat
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field.includes('albedo'))).toBe(true)
    })

    it('should fail when albedo.color is not a valid [r,g,b] array', () => {
      const collection = makeValidCollection()
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = {
        ...collection.bits[0].material,
        albedo: { color: 'red' }   // string instead of tuple
      }
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field.includes('albedo.color'))).toBe(true)
    })

    it('should fail when albedo.color has NaN values', () => {
      const collection = makeValidCollection()
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = {
        ...collection.bits[0].material,
        albedo: { color: [NaN, 1, 1] }
      }
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field.includes('albedo.color'))).toBe(true)
    })

    it('should fail when roughness is missing', () => {
      const collection = makeValidCollection()
      const mat = { ...collection.bits[0].material } as Record<string, unknown>
      delete mat.roughness
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = mat
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field.includes('roughness'))).toBe(true)
    })

    it('should fail when roughness.value is a string', () => {
      const collection = makeValidCollection()
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = {
        ...collection.bits[0].material,
        roughness: { value: 'high' }
      }
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field.includes('roughness.value'))).toBe(true)
    })

    it('should fail when metalness is missing', () => {
      const collection = makeValidCollection()
      const mat = { ...collection.bits[0].material } as Record<string, unknown>
      delete mat.metalness
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = mat
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field.includes('metalness'))).toBe(true)
    })

    it('should fail when emission is missing', () => {
      const collection = makeValidCollection()
      const mat = { ...collection.bits[0].material } as Record<string, unknown>
      delete mat.emission
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = mat
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field.includes('emission'))).toBe(true)
    })

    it('should fail when emission.intensity is not a number', () => {
      const collection = makeValidCollection()
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = {
        ...collection.bits[0].material,
        emission: { color: [1, 1, 1], intensity: 'bright' }
      }
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field.includes('emission.intensity'))).toBe(true)
    })

    it('should fail when emission.color is not a valid [r,g,b] array', () => {
      const collection = makeValidCollection()
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = {
        ...collection.bits[0].material,
        emission: { color: [1, 1], intensity: 0 }  // only 2 components
      }
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field.includes('emission.color'))).toBe(true)
    })

    it('should fail when presetId is a number', () => {
      const collection = makeValidCollection()
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = {
        ...collection.bits[0].material,
        presetId: 42
      }
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      expect(result.errors.some(e => e.field.includes('presetId'))).toBe(true)
    })

    it('should pass when presetId is null', () => {
      const collection = makeValidCollection()
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = {
        ...collection.bits[0].material,
        presetId: null
      }
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(true)
    })

    it('should pass material with advanced optional channels (clearcoat, sheen, transmission)', () => {
      const collection = makeValidCollection()
      ;(collection.bits[0] as unknown as Record<string, unknown>).material = {
        ...collection.bits[0].material,
        clearcoat: { value: 0.8, roughness: 0.2 },
        sheen: { color: [1, 0.5, 0], roughness: 0.3 },
        transmission: { value: 0.9, ior: 1.5, thickness: 1.0 }
      }
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(true)
    })

    it('should accumulate material errors from multiple bits', () => {
      const collection = makeValidCollection()
      // Add two more bits with broken materials
      collection.bits.push(
        {
          instanceId: 'bit-uuid-bad-1',
          bitId: 'test-bit',
          jointId: 'LeftHandIndex2',
          transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
          material: { materialId: 'steel', colorTint: [1, 0, 0], roughnessOverride: null, emissiveIntensity: 0 } as any
        },
        {
          instanceId: 'bit-uuid-bad-2',
          bitId: 'test-bit',
          jointId: 'LeftHandIndex3',
          transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
          material: { materialId: 'rubber', colorTint: [0, 0, 1], roughnessOverride: 0.5, emissiveIntensity: 0 } as any
        }
      )
      const result = validateBitCollection(collection)
      expect(result.valid).toBe(false)
      // Both broken bits should produce errors
      expect(result.errors.filter(e => e.field.includes('bits[1].material') || e.field.includes('bits[2].material'))).toHaveLength(2)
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
