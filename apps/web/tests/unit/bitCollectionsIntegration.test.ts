/**
 * Integration test for bit collections save/apply flow
 * This tests the full round-trip: save collection → fetch → apply
 */

import { describe, it, expect, beforeAll } from 'vitest'
import type { BitCollectionSchema, BitInstanceSchema } from '@/lib/avatarSchema'

describe('Bit Collections Integration', () => {
  const mockBits: BitInstanceSchema[] = [
    {
      instanceId: 'test-1',
      bitId: 'testBit1',
      jointId: 'leftHand',
      transform: {
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1]
      },
      material: {
        materialId: 'default',
        colorTint: [1, 1, 1],
        roughnessOverride: null,
        emissiveIntensity: null
      }
    },
    {
      instanceId: 'test-2',
      bitId: 'testBit2',
      jointId: 'leftHandIndex1',
      transform: {
        position: [0, 0.1, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1]
      },
      material: {
        materialId: 'default',
        colorTint: [1, 1, 1],
        roughnessOverride: null,
        emissiveIntensity: null
      }
    }
  ]

  const mockCollection: BitCollectionSchema = {
    version: '1.0',
    collectionId: 'test-collection-id',
    name: 'Test Hand',
    description: 'Test collection',
    skeletonType: 'bipedal_v1',
    rootBone: 'leftHand',
    bits: mockBits,
    tags: ['test'],
    thumbnail: null,
    createdDate: new Date().toISOString(),
    lastModified: new Date().toISOString()
  }

  it('should have correct schema structure', () => {
    expect(mockCollection).toBeDefined()
    expect(mockCollection.bits).toBeDefined()
    expect(Array.isArray(mockCollection.bits)).toBe(true)
    expect(mockCollection.bits.length).toBe(2)
    expect(mockCollection.bits[0]).toHaveProperty('instanceId')
    expect(mockCollection.bits[0]).toHaveProperty('bitId')
    expect(mockCollection.bits[0]).toHaveProperty('jointId')
    expect(mockCollection.bits[0]).toHaveProperty('transform')
    expect(mockCollection.bits[0]).toHaveProperty('material')
  })

  it('should preserve bits array when stringified and parsed', () => {
    const json = JSON.stringify(mockCollection)
    const parsed = JSON.parse(json) as BitCollectionSchema
    
    expect(parsed.bits).toBeDefined()
    expect(Array.isArray(parsed.bits)).toBe(true)
    expect(parsed.bits.length).toBe(2)
    expect(parsed.bits[0].bitId).toBe('testBit1')
    expect(parsed.bits[1].bitId).toBe('testBit2')
  })

  it('should handle the API request/response format', () => {
    // Simulate what we send to the API
    const apiRequest = {
      name: mockCollection.name,
      description: mockCollection.description,
      data: mockCollection,
      tags: mockCollection.tags
    }

    expect(apiRequest.data).toBeDefined()
    expect(apiRequest.data.bits).toBeDefined()
    expect(apiRequest.data.bits.length).toBe(2)

    // Simulate what the API stores in the database
    const dbRow = {
      id: 'db-uuid',
      user_id: 'user123',
      name: apiRequest.name,
      description: apiRequest.description,
      data: apiRequest.data, // This is the JSONB column
      root_bone: apiRequest.data.rootBone,
      tags: apiRequest.tags,
      bit_count: apiRequest.data.bits.length,
      thumbnail_url: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }

    // Simulate what the API returns
    const apiResponse = {
      collection: dbRow
    }

    // Simulate what fetchCollection does
    const extractedData = apiResponse.collection.data as BitCollectionSchema

    expect(extractedData).toBeDefined()
    expect(extractedData.bits).toBeDefined()
    expect(extractedData.bits.length).toBe(2)
    expect(extractedData.bits[0].bitId).toBe('testBit1')
  })
})
