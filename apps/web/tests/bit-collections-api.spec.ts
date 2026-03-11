/**
 * Integration Test: Bit Collections API Routes
 * 
 * Tests the /api/bit-collections endpoints for CRUD operations.
 * Requires the dev server running with auth context.
 */

import { test, expect } from '@playwright/test'

// Note: These tests call the API routes directly. They assume:
// 1. Dev server running at localhost:3000
// 2. User is authenticated (or the test infrastructure provides auth)

test.describe('Bit Collections API', () => {
  let createdCollectionId: string | null = null

  test.afterAll(async ({ request }) => {
    // Clean up: delete the test collection if it was created
    if (createdCollectionId) {
      try {
        await request.delete(`/api/bit-collections/${createdCollectionId}`)
      } catch {
        // Ignore cleanup errors
      }
    }
  })

  test('GET /api/bit-collections should return array', async ({ request }) => {
    const response = await request.get('/api/bit-collections')
    // Might return 401 if not authenticated in test env
    if (response.status() === 401) {
      test.skip()
      return
    }
    expect(response.status()).toBe(200)
    const body = await response.json()
    expect(Array.isArray(body)).toBe(true)
  })

  test('POST /api/bit-collections should create a collection', async ({ request }) => {
    const payload = {
      name: `Test Collection ${Date.now()}`,
      description: 'Automated test collection',
      rootBone: 'LeftHand',
      tags: ['test', 'automated'],
      data: {
        version: '1.0',
        collectionId: 'test-' + Date.now(),
        name: `Test Collection ${Date.now()}`,
        description: 'Automated test',
        skeletonType: 'bipedal_v1',
        rootBone: 'LeftHand',
        bits: [
          {
            instanceId: 'bit-test-1',
            bitId: 'test-bit',
            jointId: 'LeftHandIndex1',
            transform: {
              position: [0, 0, 0],
              rotation: [0, 0, 0],
              scale: [1, 1, 1]
            },
            material: {
              albedo:    { color: [1, 1, 1] },
              roughness: { value: 0.5 },
              metalness: { value: 0.0 },
              normal:    { scale: 1.0 },
              ao:        { intensity: 1.0 },
              emission:  { color: [1, 1, 1], intensity: 0 },
              presetId: 'default'
            }
          }
        ],
        tags: ['test'],
        thumbnail: null,
        createdDate: new Date().toISOString(),
        lastModified: new Date().toISOString()
      }
    }

    const response = await request.post('/api/bit-collections', { data: payload })
    if (response.status() === 401) {
      test.skip()
      return
    }
    expect(response.status()).toBe(201)
    const body = await response.json()
    expect(body.id).toBeDefined()
    expect(body.name).toBe(payload.name)
    createdCollectionId = body.id
  })

  test('GET /api/bit-collections/:id should return collection', async ({ request }) => {
    if (!createdCollectionId) {
      test.skip()
      return
    }
    const response = await request.get(`/api/bit-collections/${createdCollectionId}`)
    if (response.status() === 401) {
      test.skip()
      return
    }
    expect(response.status()).toBe(200)
    const body = await response.json()
    expect(body.id).toBe(createdCollectionId)
    expect(body.data).toBeDefined()
    expect(body.data.bits).toHaveLength(1)
  })

  test('PUT /api/bit-collections/:id should update collection', async ({ request }) => {
    if (!createdCollectionId) {
      test.skip()
      return
    }
    const response = await request.put(`/api/bit-collections/${createdCollectionId}`, {
      data: {
        name: 'Updated Test Collection',
        description: 'Updated description',
        tags: ['test', 'updated']
      }
    })
    if (response.status() === 401) {
      test.skip()
      return
    }
    expect(response.status()).toBe(200)
    const body = await response.json()
    expect(body.name).toBe('Updated Test Collection')
  })

  test('POST /api/bit-collections with duplicate name should return 409', async ({ request }) => {
    if (!createdCollectionId) {
      test.skip()
      return
    }
    // Try to create another collection with the updated name
    const payload = {
      name: 'Updated Test Collection',
      description: 'Duplicate',
      rootBone: 'LeftHand',
      tags: [],
      data: {
        version: '1.0',
        collectionId: 'test-dup-' + Date.now(),
        name: 'Updated Test Collection',
        description: 'Duplicate',
        skeletonType: 'bipedal_v1',
        rootBone: 'LeftHand',
        bits: [{
          instanceId: 'bit-dup-1',
          bitId: 'test-bit',
          jointId: 'LeftHand',
          transform: { position: [0,0,0], rotation: [0,0,0], scale: [1,1,1] },
          material: { albedo: { color: [1, 1, 1] }, roughness: { value: 0.5 }, metalness: { value: 0.0 }, normal: { scale: 1.0 }, ao: { intensity: 1.0 }, emission: { color: [1, 1, 1], intensity: 0 }, presetId: 'default' }
        }],
        tags: [],
        thumbnail: null,
        createdDate: new Date().toISOString(),
        lastModified: new Date().toISOString()
      }
    }
    const response = await request.post('/api/bit-collections', { data: payload })
    if (response.status() === 401) {
      test.skip()
      return
    }
    expect(response.status()).toBe(409)
  })

  test('DELETE /api/bit-collections/:id should delete collection', async ({ request }) => {
    if (!createdCollectionId) {
      test.skip()
      return
    }
    const response = await request.delete(`/api/bit-collections/${createdCollectionId}`)
    if (response.status() === 401) {
      test.skip()
      return
    }
    expect(response.status()).toBe(200)

    // Verify it's gone
    const getResponse = await request.get(`/api/bit-collections/${createdCollectionId}`)
    expect(getResponse.status()).toBe(404)
    createdCollectionId = null // Prevent cleanup from trying again
  })

  test('GET /api/bit-collections/:id for non-existent returns 404', async ({ request }) => {
    const response = await request.get('/api/bit-collections/00000000-0000-0000-0000-000000000000')
    if (response.status() === 401) {
      test.skip()
      return
    }
    expect(response.status()).toBe(404)
  })
})
