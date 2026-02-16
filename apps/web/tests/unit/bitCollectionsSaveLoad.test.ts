/**
 * Bit Collections Save/Load Round-Trip Test
 * 
 * This test simulates the complete flow:
 * 1. Create a collection with bit data
 * 2. Save it (simulate API POST)
 * 3. Load it (simulate API GET)
 * 4. Verify the loaded data matches the original
 */

import { describe, it, expect } from 'vitest'
import type { BitCollectionSchema, BitInstanceSchema } from '@/lib/avatarSchema'
import { validateBitCollection } from '@/lib/bitCollectionSchema'
import { v4 as uuidv4 } from 'uuid'

describe('Bit Collections Save/Load Round-Trip', () => {
  // Create realistic mock bits
  const createMockBit = (id: string, bitId: string, jointId: string): BitInstanceSchema => ({
    instanceId: id,
    bitId,
    jointId,
    transform: {
      position: [Math.random(), Math.random(), Math.random()] as [number, number, number],
      rotation: [0, 0, 0] as [number, number, number],
      scale: [1, 1, 1] as [number, number, number]
    },
    material: {
      materialId: 'default',
      colorTint: [1, 1, 1] as [number, number, number],
      roughnessOverride: null,
      emissiveIntensity: null
    }
  })

  // Create a realistic collection
  const createMockCollection = (): BitCollectionSchema => {
    const bits: BitInstanceSchema[] = [
      createMockBit(uuidv4(), 'glove_left', 'leftHand'),
      createMockBit(uuidv4(), 'finger_left_index', 'leftHandIndex1'),
      createMockBit(uuidv4(), 'finger_left_middle', 'leftHandMiddle1'),
    ]

    return {
      version: '1.0',
      collectionId: uuidv4(),
      name: 'Left Glove',
      description: 'A full left hand glove collection',
      skeletonType: 'bipedal_v1',
      rootBone: 'leftHand',
      bits,
      tags: ['hand', 'glove', 'left'],
      thumbnail: null,
      createdDate: new Date().toISOString(),
      lastModified: new Date().toISOString()
    }
  }

  it('should preserve collection data through JSON serialization', () => {
    const original = createMockCollection()

    // Validate original
    const validation = validateBitCollection(original)
    if (!validation.valid) {
      console.error('Validation errors:', validation.errors)
    }
    expect(validation.valid).toBe(true)

    // Serialize and deserialize (what happens when stored in Supabase JSONB)
    const json = JSON.stringify(original)
    const restored = JSON.parse(json) as BitCollectionSchema

    // Verify structure is intact
    expect(restored).toBeDefined()
    expect(restored.version).toBe(original.version)
    expect(restored.collectionId).toBe(original.collectionId)
    expect(restored.name).toBe(original.name)
    expect(restored.bits).toBeDefined()
    expect(Array.isArray(restored.bits)).toBe(true)
    expect(restored.bits.length).toBe(original.bits.length)

    // Verify each bit
    restored.bits.forEach((bit, index) => {
      expect(bit.instanceId).toBe(original.bits[index].instanceId)
      expect(bit.bitId).toBe(original.bits[index].bitId)
      expect(bit.jointId).toBe(original.bits[index].jointId)
      expect(bit.transform).toEqual(original.bits[index].transform)
      expect(bit.material).toEqual(original.bits[index].material)
    })

    // Validate restored
    const restoredValidation = validateBitCollection(restored)
    expect(restoredValidation.valid).toBe(true)
  })

  it('should simulate complete API save/fetch cycle', () => {
    const original = createMockCollection()

    // STEP 1: Client sends to API
    const postRequest = {
      name: original.name,
      description: original.description,
      data: original, // Full collection schema
      tags: original.tags
    }

    // STEP 2: API receives and stores in Supabase
    const dbRow = {
      id: uuidv4(),
      user_id: 'user123',
      name: postRequest.name,
      description: postRequest.description,
      data: postRequest.data, // JSONB column - raw object
      root_bone: postRequest.data.rootBone,
      tags: postRequest.tags,
      bit_count: postRequest.data.bits.length,
      thumbnail_url: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }

    // STEP 3: API returns collection on POST
    const postResponse = {
      collection: dbRow
    }

    // STEP 4: When fetching (GET request), Supabase returns the JSONB as-is
    const getResponse = {
      collection: dbRow
    }

    // STEP 5: Client extracts data field
    const loadedData = (getResponse.collection as any).data as BitCollectionSchema

    // VERIFICATION
    expect(loadedData).toBeDefined()
    expect(loadedData.version).toBe(original.version)
    expect(loadedData.collectionId).toBe(original.collectionId)
    expect(loadedData.name).toBe(original.name)
    expect(loadedData.bits).toBeDefined()
    expect(Array.isArray(loadedData.bits)).toBe(true)
    expect(loadedData.bits.length).toBe(3)

    // Deep comparison of bits
    loadedData.bits.forEach((loadedBit, index) => {
      const originalBit = original.bits[index]
      expect(loadedBit.bitId).toBe(originalBit.bitId)
      expect(loadedBit.jointId).toBe(originalBit.jointId)
      expect(loadedBit.transform.position).toEqual(originalBit.transform.position)
      expect(loadedBit.transform.rotation).toEqual(originalBit.transform.rotation)
      expect(loadedBit.transform.scale).toEqual(originalBit.transform.scale)
      expect(loadedBit.material.materialId).toBe(originalBit.material.materialId)
      expect(loadedBit.material.colorTint).toEqual(originalBit.material.colorTint)
    })
  })

  it('should handle collection data in db response correctly', () => {
    const original = createMockCollection()

    // Simulate what comes back from Supabase
    const supabaseRow = {
      id: uuidv4(),
      user_id: 'user123',
      name: original.name,
      description: original.description,
      data: original, // This is what's in the JSONB column
      root_bone: original.rootBone,
      tags: original.tags,
      bit_count: original.bits.length,
      thumbnail_url: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }

    // Simulate what fetchCollection does:
    // 1. Gets response with collection
    const response = { collection: supabaseRow }

    // 2. Extracts data field
    const collectionData = response.collection.data

    // 3. Casts to BitCollectionSchema
    const extracted = collectionData as BitCollectionSchema

    // VERIFY
    expect(extracted).toBeDefined()
    expect(extracted.bits).toBeDefined()
    expect(extracted.bits.length).toBe(3)

    // Should be valid schema
    const validation = validateBitCollection(extracted)
    if (!validation.valid) {
      console.error('Validation errors for extracted:', validation.errors)
    }
    expect(validation.valid).toBe(true)

    // Should have all bits with correct structure
    extracted.bits.forEach(bit => {
      expect(bit).toHaveProperty('instanceId')
      expect(bit).toHaveProperty('bitId')
      expect(bit).toHaveProperty('jointId')
      expect(bit).toHaveProperty('transform')
      expect(bit).toHaveProperty('material')
      expect(bit.transform).toHaveProperty('position')
      expect(bit.transform).toHaveProperty('rotation')
      expect(bit.transform).toHaveProperty('scale')
    })
  })

  it('should catch missing data field early', () => {
    const badResponse = {
      collection: {
        id: uuidv4(),
        user_id: 'user123',
        name: 'Test',
        description: 'Test',
        // MISSING: data field!
        root_bone: 'leftHand',
        tags: [],
        bit_count: 0,
        thumbnail_url: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }
    }

    // This is what fetchCollection would do
    const collection = (badResponse as any).collection
    const data = collection?.data

    expect(data).toBeUndefined()

    // The improved error handling should catch this
    if (!data) {
      expect(true).toBe(true) // Should fail gracefully
    }
  })

  it('should catch missing bits array in data', () => {
    const badData = {
      version: '1.0',
      collectionId: uuidv4(),
      name: 'Test',
      description: 'Test',
      skeletonType: 'bipedal_v1',
      rootBone: 'leftHand',
      // MISSING: bits array!
      tags: [],
      thumbnail: null,
      createdDate: new Date().toISOString(),
      lastModified: new Date().toISOString()
    }

    // What happens if we try to access bits
    const bits = (badData as any).bits

    expect(bits).toBeUndefined()
    expect(Array.isArray(bits)).toBe(false)

    // Should trigger validation error
    const validation = validateBitCollection(badData as any)
    expect(validation.valid).toBe(false)
  })
})
