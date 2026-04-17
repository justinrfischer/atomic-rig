/**
 * Bit Collection Manager - Client-side CRUD and apply logic for bit collections
 * 
 * Provides functions to:
 * - Save selected bits as a collection
 * - Apply a collection to the current avatar
 * - Mirror a collection (e.g., left hand → right hand)
 * - List, fetch, and delete collections via API
 */

import { v4 as uuidv4 } from 'uuid'
import { type BitInstanceSchema, type AppliedCollectionRef } from './avatarSchema'
import { type BitInstance, useAvatarStore } from './avatarStore'
import {
  type BitCollectionSchema,
  type BitCollectionSummary,
  COLLECTION_CURRENT_VERSION,
  validateBitCollection
} from './bitCollectionSchema'
import {
  swapBoneName,
  mirrorBitData,
  findCommonAncestor,
  getBoneSubtree,
  type MirrorDirection
} from './mirrorUtils'

/**
 * Cache for collection listings to avoid repeated API calls
 */
let collectionsCache: BitCollectionSummary[] | null = null
let cacheTimestamp: number = 0
const CACHE_TTL_MS = 30_000 // 30 seconds

/**
 * Invalidate the collections list cache
 */
export function invalidateCollectionsCache(): void {
  collectionsCache = null
  cacheTimestamp = 0
}

/**
 * List all bit collections for the current user
 */
export async function listCollections(): Promise<BitCollectionSummary[]> {
  // Return cached if fresh
  if (collectionsCache && Date.now() - cacheTimestamp < CACHE_TTL_MS) {
    return collectionsCache
  }

  const response = await fetch('/api/bit-collections')
  if (!response.ok) {
    throw new Error(`Failed to list collections: ${response.statusText}`)
  }

  const { collections } = await response.json()
  collectionsCache = collections
  cacheTimestamp = Date.now()
  return collections
}

/**
 * Fetch full collection data by ID
 */
export async function fetchCollection(id: string): Promise<BitCollectionSchema> {
  const response = await fetch(`/api/bit-collections/${id}`)
  if (!response.ok) {
    throw new Error(`Failed to fetch collection: ${response.statusText}`)
  }

  const { collection } = await response.json()

  if (!collection) {
    throw new Error('Collection not found in response')
  }

  if (!collection.data) {
    console.error('Collection missing data field:', collection)
    throw new Error('Collection data is missing')
  }

  if (!collection.data.bits) {
    console.error('Collection data missing bits:', collection.data)
    throw new Error('Collection data missing bits array')
  }

  return collection.data as BitCollectionSchema
}

/**
 * BitCollectionSchema plus DB-level metadata needed for update tracking
 */
export interface CollectionWithMeta extends BitCollectionSchema {
  _dbId: string      // bit_collections.id (DB row UUID)
  _updatedAt: string // DB updated_at (ISO 8601)
}

/**
 * Fetch full collection data including DB row metadata (id, updated_at).
 * Use this instead of fetchCollection when you need to build an AppliedCollectionRef.
 */
export async function fetchCollectionWithMeta(id: string): Promise<CollectionWithMeta> {
  const response = await fetch(`/api/bit-collections/${id}`)
  if (!response.ok) {
    throw new Error(`Failed to fetch collection: ${response.statusText}`)
  }

  const { collection } = await response.json()

  if (!collection?.data?.bits) {
    throw new Error('Collection data missing bits array')
  }

  return {
    ...(collection.data as BitCollectionSchema),
    _dbId: collection.id as string,
    _updatedAt: (collection.updated_at ?? collection.data.lastModified) as string,
  }
}

/**
 * Save selected bits from the current avatar as a new collection
 * 
 * @param name - Collection name
 * @param description - Collection description
 * @param instanceIds - Instance IDs of bits to include (from placedBits)
 * @param tags - Optional tags for filtering
 * @param thumbnail - Optional data URL thumbnail (PNG/WebP with alpha preferred)
 * @returns The created collection summary
 */
export async function saveSelectionAsCollection(
  name: string,
  description: string,
  instanceIds: string[],
  tags: string[] = [],
  thumbnail: string | null = null
): Promise<BitCollectionSummary> {
  const store = useAvatarStore.getState()
  
  // Extract selected bits from store
  const selectedBits = store.placedBits.filter(b => instanceIds.includes(b.id))
  
  if (selectedBits.length === 0) {
    throw new Error('No bits selected to save as collection')
  }

  // Convert runtime BitInstance to schema BitInstanceSchema
  const bits: BitInstanceSchema[] = selectedBits.map(bit => ({
    instanceId: uuidv4(), // New IDs for the collection template
    bitId: bit.bitId,
    jointId: bit.jointId,
    transform: {
      position: [...bit.transform.position] as [number, number, number],
      rotation: [...bit.transform.rotation] as [number, number, number],
      scale: [...bit.transform.scale] as [number, number, number]
    },
    material: { ...bit.material }
  }))

  // Find the common ancestor bone
  const boneNames = [...new Set(selectedBits.map(b => b.jointId))]
  const rootBone = findCommonAncestor(boneNames) || boneNames[0]

  const now = new Date().toISOString()
  const collectionData: BitCollectionSchema = {
    version: COLLECTION_CURRENT_VERSION,
    collectionId: uuidv4(),
    name,
    description,
    skeletonType: 'bipedal_v1',
    rootBone,
    bits,
    tags,
    thumbnail,
    createdDate: now,
    lastModified: now
  }

  // Validate before saving
  const validation = validateBitCollection(collectionData)
  if (!validation.valid) {
    const errorMessages = validation.errors.map(e => e.message).join(', ')
    throw new Error(`Collection validation failed: ${errorMessages}`)
  }

  // POST to API
  const response = await fetch('/api/bit-collections', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      description,
      data: collectionData,
      tags,
      // Persist the thumbnail in the dedicated DB column so the marketplace and
      // profile page can read it without parsing the JSONB data field.
      thumbnail_url: thumbnail || null
    })
  })

  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.error || 'Failed to save collection')
  }

  const { collection } = await response.json()

  // Invalidate cache
  invalidateCollectionsCache()

  return {
    id: collection.id,
    collectionId: collectionData.collectionId,
    name,
    description,
    rootBone,
    bitCount: bits.length,
    tags,
    thumbnail,
    bitThumbnails: [],
    createdDate: now,
    lastModified: now
  }
}
/**
 * Apply a collection to the current avatar
 *
 * @param collectionId - Database row ID of the collection
 * @param conflictMode - How to handle bits already on target joints
 * @param mirror - If set, mirror the collection before applying
 * @returns Array of instance IDs of the newly placed bits
 */
export async function applyCollection(
  collectionId: string,
  conflictMode: 'add' | 'replace' = 'add',
  mirror?: MirrorDirection
): Promise<string[]> {
  const collectionData = await fetchCollectionWithMeta(collectionId)

  let bitsToApply = collectionData.bits
  if (mirror) {
    bitsToApply = bitsToApply.map(bit => mirrorBitData(bit, mirror))
  }

  const ref: AppliedCollectionRef = {
    dbId: collectionId,
    collectionId: collectionData.collectionId,
    name: collectionData.name,
    snapshotLastModified: collectionData.lastModified,
    appliedAt: new Date().toISOString(),
    mirrored: mirror !== undefined,
  }

  const store = useAvatarStore.getState()
  return store.applyBitCollection(bitsToApply, conflictMode, collectionData.collectionId, ref)
}

/**
 * Apply collection data directly (without fetching from API).
 * Pass dbId when available (e.g., from BitCollectionSummary) so the
 * applied collection ref can be used for update detection later.
 */
export function applyCollectionData(
  collectionData: BitCollectionSchema,
  conflictMode: 'add' | 'replace' = 'add',
  mirror?: MirrorDirection,
  dbId?: string
): string[] {
  let bitsToApply = collectionData.bits
  if (mirror) {
    bitsToApply = bitsToApply.map(bit => mirrorBitData(bit, mirror))
  }

  const ref: AppliedCollectionRef | undefined = dbId
    ? {
        dbId,
        collectionId: collectionData.collectionId,
        name: collectionData.name,
        snapshotLastModified: collectionData.lastModified,
        appliedAt: new Date().toISOString(),
        mirrored: mirror !== undefined,
      }
    : undefined

  const store = useAvatarStore.getState()
  return store.applyBitCollection(bitsToApply, conflictMode, collectionData.collectionId, ref)
}

/**
 * Delete a collection
 */
export async function deleteCollection(id: string): Promise<void> {
  const response = await fetch(`/api/bit-collections/${id}`, {
    method: 'DELETE'
  })

  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.error || 'Failed to delete collection')
  }

  invalidateCollectionsCache()
}

/**
 * Update a collection
 */
export async function updateCollection(
  id: string,
  updates: {
    name?: string
    description?: string
    tags?: string[]
    data?: BitCollectionSchema
  }
): Promise<void> {
  const response = await fetch(`/api/bit-collections/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates)
  })

  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.error || 'Failed to update collection')
  }

  invalidateCollectionsCache()
}

/**
 * Get all bits on a bone subtree from the current avatar
 * Useful for "Save subtree as Collection" from the outliner
 */
export function getBitsOnSubtree(rootBone: string): BitInstance[] {
  const store = useAvatarStore.getState()
  const subtreeBones = new Set(getBoneSubtree(rootBone))
  return store.placedBits.filter(bit => subtreeBones.has(bit.jointId))
}

/**
 * A stale collection: the server version is newer than what is stored in the avatar.
 */
export interface StaleCollectionUpdate {
  ref: AppliedCollectionRef
  newData: CollectionWithMeta
}

/**
 * Check whether any applied collections have been updated on the server.
 * Returns entries where the server lastModified is newer than the avatar's snapshot.
 * Silently skips collections that are deleted or inaccessible.
 */
export async function checkCollectionUpdates(
  appliedCollections: AppliedCollectionRef[]
): Promise<StaleCollectionUpdate[]> {
  if (!appliedCollections.length) return []

  const results: StaleCollectionUpdate[] = []
  await Promise.all(
    appliedCollections.map(async (ref) => {
      try {
        const data = await fetchCollectionWithMeta(ref.dbId)
        if (data.lastModified > ref.snapshotLastModified) {
          results.push({ ref, newData: data })
        }
      } catch {
        // Collection deleted or inaccessible — skip silently
      }
    })
  )
  return results
}

/**
 * Check if applying a collection would conflict with existing bits
 * Returns the set of joints that already have bits
 */
export function checkCollectionConflicts(
  bits: BitInstanceSchema[],
  mirror?: MirrorDirection
): { conflictingJoints: string[], conflictingBitCount: number } {
  const store = useAvatarStore.getState()
  const existingJoints = new Set(store.placedBits.map(b => b.jointId))

  let targetBits = bits
  if (mirror) {
    targetBits = bits.map(bit => mirrorBitData(bit, mirror))
  }

  const conflictingJoints = [...new Set(
    targetBits
      .map(b => b.jointId)
      .filter(j => existingJoints.has(j))
  )]

  const conflictingBitCount = store.placedBits.filter(b => conflictingJoints.includes(b.jointId)).length

  return { conflictingJoints, conflictingBitCount }
}
