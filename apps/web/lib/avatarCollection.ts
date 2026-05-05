/**
 * Avatar Collection - Manage saved avatars in localStorage
 * 
 * Provides collection storage, indexing, and management for saved avatars
 */

import type { Avatar } from './avatarSchema'
import { deserializeAvatar } from './avatarSerializer'

/**
 * Avatar summary for gallery display
 */
export interface AvatarSummary {
  avatarId: string
  name: string
  thumbnail: string | null
  lastModified: string      // ISO 8601
  bitCount: number
  createdDate: string        // ISO 8601
}

/**
 * Collection index stored in localStorage
 */
interface CollectionIndex {
  version: string
  avatars: AvatarSummary[]
  lastUpdated: string
}

// localStorage keys
const COLLECTION_INDEX_KEY = 'atomicrig_collection_index'
const AVATAR_KEY_PREFIX = 'atomicrig_avatar_'

/**
 * Get avatar localStorage key
 */
function getAvatarKey(avatarId: string): string {
  return `${AVATAR_KEY_PREFIX}${avatarId}`
}

/**
 * Load collection index from localStorage
 */
function loadIndex(): CollectionIndex {
  try {
    const json = localStorage.getItem(COLLECTION_INDEX_KEY)
    if (!json) {
      // Initialize empty index
      return {
        version: '1.0',
        avatars: [],
        lastUpdated: new Date().toISOString()
      }
    }
    
    const index = JSON.parse(json) as CollectionIndex
    return index
  } catch (error) {
    console.error('Failed to load collection index:', error)
    // Return empty index on error
    return {
      version: '1.0',
      avatars: [],
      lastUpdated: new Date().toISOString()
    }
  }
}

/**
 * Save collection index to localStorage
 */
function saveIndex(index: CollectionIndex): void {
  try {
    index.lastUpdated = new Date().toISOString()
    const json = JSON.stringify(index)
    localStorage.setItem(COLLECTION_INDEX_KEY, json)
  } catch (error) {
    console.error('Failed to save collection index:', error)
    throw new Error('Failed to save collection index')
  }
}

/**
 * Save avatar to collection
 * 
 * Stores avatar and updates index
 * 
 * @param avatar - Avatar to save
 * @returns Success status
 */
/**
 * Returns true if `e` is a localStorage quota-exceeded error.
 */
function isQuotaError(e: unknown): boolean {
  if (e instanceof DOMException) {
    return (
      e.name === 'QuotaExceededError' ||
      e.name === 'NS_ERROR_DOM_QUOTA_REACHED' // Firefox
    )
  }
  const msg = e instanceof Error ? e.message : String(e)
  return msg.toLowerCase().includes('quota')
}

/**
 * Evict the oldest avatar from localStorage to free space.
 * Returns true if something was evicted.
 */
function evictOldest(): boolean {
  const index = loadIndex()
  if (index.avatars.length === 0) return false
  // Index is already sorted newest-first; oldest is last.
  const oldest = index.avatars[index.avatars.length - 1]
  localStorage.removeItem(getAvatarKey(oldest.avatarId))
  index.avatars = index.avatars.slice(0, -1)
  try { saveIndex(index) } catch { /* best-effort */ }
  return true
}

export function saveAvatarToCollection(avatar: Avatar): {
  success: boolean
  error?: string
} {
  try {
    // Save avatar to localStorage. Use compact JSON (no indent) — pretty-printing
    // bloats the payload by ~1.5–2× and was hitting the 5MB origin quota for
    // assistant-built avatars with many bits + procedural materials.
    const key = getAvatarKey(avatar.avatarId)
    const json = JSON.stringify(avatar)
    try {
      localStorage.setItem(key, json)
    } catch (e) {
      if (!isQuotaError(e)) throw e
      // Try evicting the oldest saved avatar once and retry.
      if (!evictOldest()) throw e
      localStorage.setItem(key, json) // throws again if still over quota
    }
    
    // Update index
    const index = loadIndex()
    
    // Create summary
    const summary: AvatarSummary = {
      avatarId: avatar.avatarId,
      name: avatar.name,
      thumbnail: avatar.metadata.thumbnail,
      lastModified: avatar.lastModified,
      bitCount: avatar.bits.length,
      createdDate: avatar.createdDate
    }
    
    // Check if avatar already exists in index
    const existingIndex = index.avatars.findIndex(a => a.avatarId === avatar.avatarId)
    
    if (existingIndex >= 0) {
      // Update existing entry
      index.avatars[existingIndex] = summary
    } else {
      // Add new entry
      index.avatars.push(summary)
    }
    
    // Sort by lastModified (newest first)
    index.avatars.sort((a, b) => 
      new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime()
    )
    
    // Save index
    saveIndex(index)
    
    return { success: true }
  } catch (error) {
    console.error('Failed to save avatar to collection:', error)
    if (isQuotaError(error)) {
      return {
        success: false,
        error: 'Storage quota exceeded. Delete old avatars to free space.'
      }
    }
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    return {
      success: false,
      error: `Failed to save avatar: ${errorMessage}`
    }
  }
}

/**
 * Load avatar from collection
 * 
 * @param avatarId - Avatar ID to load
 * @returns Avatar object or null if not found
 */
export function loadAvatarFromCollection(avatarId: string): Avatar | null {
  try {
    const key = getAvatarKey(avatarId)
    const json = localStorage.getItem(key)
    
    if (!json) {
      return null
    }
    
    // Deserialize and validate
    const avatar = deserializeAvatar(json)
    return avatar
  } catch (error) {
    console.error('Failed to load avatar from collection:', error)
    return null
  }
}

/**
 * Delete avatar from collection
 * 
 * @param avatarId - Avatar ID to delete
 * @returns Success status
 */
export function deleteAvatarFromCollection(avatarId: string): {
  success: boolean
  error?: string
} {
  try {
    // Remove avatar from localStorage
    const key = getAvatarKey(avatarId)
    localStorage.removeItem(key)
    
    // Update index
    const index = loadIndex()
    index.avatars = index.avatars.filter(a => a.avatarId !== avatarId)
    saveIndex(index)
    
    return { success: true }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    console.error('Failed to delete avatar from collection:', error)
    return {
      success: false,
      error: `Failed to delete avatar: ${errorMessage}`
    }
  }
}

/**
 * List all avatars in collection
 * 
 * @returns Array of avatar summaries sorted by lastModified (newest first)
 */
export function listAvatars(): AvatarSummary[] {
  const index = loadIndex()
  return index.avatars
}

/**
 * Get avatar count
 * 
 * @returns Number of avatars in collection
 */
export function getAvatarCount(): number {
  const index = loadIndex()
  return index.avatars.length
}

/**
 * Get avatar summary by ID
 * 
 * @param avatarId - Avatar ID
 * @returns Avatar summary or null
 */
export function getAvatarSummary(avatarId: string): AvatarSummary | null {
  const index = loadIndex()
  return index.avatars.find(a => a.avatarId === avatarId) || null
}

/**
 * Rebuild collection index from stored avatars
 * 
 * Scans localStorage for all avatar keys and rebuilds index
 * Useful for recovery if index is corrupted
 * 
 * @returns Rebuilt index info
 */
export function rebuildIndex(): {
  success: boolean
  avatarsFound: number
  errors: number
} {
  const newIndex: CollectionIndex = {
    version: '1.0',
    avatars: [],
    lastUpdated: new Date().toISOString()
  }
  
  let avatarsFound = 0
  let errors = 0
  
  try {
    // Scan localStorage for avatar keys
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key || !key.startsWith(AVATAR_KEY_PREFIX)) {
        continue
      }
      
      try {
        const json = localStorage.getItem(key)
        if (!json) continue
        
        const avatar = deserializeAvatar(json)
        
        // Create summary
        const summary: AvatarSummary = {
          avatarId: avatar.avatarId,
          name: avatar.name,
          thumbnail: avatar.metadata.thumbnail,
          lastModified: avatar.lastModified,
          bitCount: avatar.bits.length,
          createdDate: avatar.createdDate
        }
        
        newIndex.avatars.push(summary)
        avatarsFound++
      } catch {
        errors++
        console.warn(`Failed to parse avatar from key: ${key}`)
      }
    }
    
    // Sort by lastModified (newest first)
    newIndex.avatars.sort((a, b) => 
      new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime()
    )
    
    // Save rebuilt index
    saveIndex(newIndex)
    
    return {
      success: true,
      avatarsFound,
      errors
    }
  } catch (error) {
    console.error('Failed to rebuild index:', error)
    return {
      success: false,
      avatarsFound: 0,
      errors: 0
    }
  }
}

/**
 * Clear entire collection (destructive!)
 * 
 * Removes all avatars and index from localStorage
 * 
 * @returns Success status
 */
export function clearCollection(): {
  success: boolean
  deletedCount: number
} {
  try {
    const index = loadIndex()
    let deletedCount = 0
    
    // Delete all avatars
    for (const summary of index.avatars) {
      const key = getAvatarKey(summary.avatarId)
      localStorage.removeItem(key)
      deletedCount++
    }
    
    // Clear index
    localStorage.removeItem(COLLECTION_INDEX_KEY)
    
    return {
      success: true,
      deletedCount
    }
  } catch (error) {
    console.error('Failed to clear collection:', error)
    return {
      success: false,
      deletedCount: 0
    }
  }
}

/**
 * Get collection storage size estimate
 * 
 * @returns Size in bytes
 */
export function getCollectionSize(): number {
  let totalSize = 0
  
  try {
    // Calculate index size
    const indexJson = localStorage.getItem(COLLECTION_INDEX_KEY)
    if (indexJson) {
      totalSize += indexJson.length * 2 // UTF-16 = 2 bytes per char
    }
    
    // Calculate all avatar sizes
    const index = loadIndex()
    for (const summary of index.avatars) {
      const key = getAvatarKey(summary.avatarId)
      const json = localStorage.getItem(key)
      if (json) {
        totalSize += (key.length + json.length) * 2
      }
    }
  } catch (error) {
    console.error('Failed to calculate collection size:', error)
  }
  
  return totalSize
}
