/**
 * Auto-Save Utilities - localStorage persistence for avatar auto-save
 * 
 * Provides auto-save functionality with backup rotation and quota management
 */

import type { Avatar } from './avatarSchema'

// localStorage keys
const AUTOSAVE_KEY = 'atomicrig_autosave_v1'
const AUTOSAVE_BACKUP_KEY = 'atomicrig_autosave_backup'

/**
 * Auto-save wrapper containing avatar data and metadata
 */
interface AutoSaveData {
  avatar: Avatar
  timestamp: string
  version: string
}

/**
 * Storage usage information
 */
export interface StorageUsage {
  used: number        // Bytes used
  total: number       // Total bytes available (5MB typical)
  percentage: number  // Usage percentage (0-100)
}

/**
 * Save avatar to localStorage auto-save slot
 * 
 * Rotates previous auto-save to backup before overwriting
 * 
 * @param avatar - Avatar object to save
 * @returns Success status
 */
export function saveToLocalStorage(avatar: Avatar): { success: boolean; error?: string } {
  try {
    // Check storage quota before save
    const usage = getStorageUsage()
    if (usage.percentage >= 95) {
      return {
        success: false,
        error: 'Storage quota exceeded (95%). Delete old avatars to free space.'
      }
    }
    
    // Rotate current auto-save to backup
    const currentAutoSave = localStorage.getItem(AUTOSAVE_KEY)
    if (currentAutoSave) {
      try {
        localStorage.setItem(AUTOSAVE_BACKUP_KEY, currentAutoSave)
      } catch (backupError) {
        // If backup fails, continue with save (backup is nice-to-have)
        console.warn('Failed to create auto-save backup:', backupError)
      }
    }
    
    // Create auto-save data with timestamp
    const autoSaveData: AutoSaveData = {
      avatar,
      timestamp: new Date().toISOString(),
      version: '1.0'
    }
    
    // Save to localStorage
    const json = JSON.stringify(autoSaveData)
    localStorage.setItem(AUTOSAVE_KEY, json)
    
    return { success: true }
  } catch (error) {
    // Handle quota exceeded or other errors
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    console.error('Auto-save failed:', error)
    
    // Check if quota exceeded
    if (errorMessage.includes('quota') || errorMessage.includes('QuotaExceededError')) {
      return {
        success: false,
        error: 'Storage quota exceeded. Export and delete old avatars to free space.'
      }
    }
    
    return {
      success: false,
      error: `Auto-save failed: ${errorMessage}`
    }
  }
}

/**
 * Load avatar from localStorage auto-save slot
 * 
 * @returns Auto-save data or null if not found
 */
export function loadFromLocalStorage(): AutoSaveData | null {
  try {
    const json = localStorage.getItem(AUTOSAVE_KEY)
    if (!json) {
      return null
    }
    
    const data = JSON.parse(json) as AutoSaveData
    
    // Validate structure
    if (!data.avatar || !data.timestamp) {
      console.warn('Invalid auto-save data structure')
      return null
    }
    
    return data
  } catch (error) {
    console.error('Failed to load auto-save:', error)
    return null
  }
}

/**
 * Load avatar from backup auto-save slot
 * 
 * Used as fallback if primary auto-save is corrupted
 * 
 * @returns Backup auto-save data or null
 */
export function loadBackupFromLocalStorage(): AutoSaveData | null {
  try {
    const json = localStorage.getItem(AUTOSAVE_BACKUP_KEY)
    if (!json) {
      return null
    }
    
    const data = JSON.parse(json) as AutoSaveData
    
    if (!data.avatar || !data.timestamp) {
      console.warn('Invalid backup auto-save data structure')
      return null
    }
    
    return data
  } catch (error) {
    console.error('Failed to load backup auto-save:', error)
    return null
  }
}

/**
 * Check if auto-save exists and is recent
 * 
 * @param maxAgeMinutes - Maximum age in minutes to consider "recent" (default: 60)
 * @returns True if recent auto-save exists
 */
export function hasRecentAutoSave(maxAgeMinutes: number = 60): boolean {
  const autoSave = loadFromLocalStorage()
  if (!autoSave) {
    return false
  }
  
  const saveTime = new Date(autoSave.timestamp).getTime()
  const now = Date.now()
  const ageMinutes = (now - saveTime) / (1000 * 60)
  
  return ageMinutes <= maxAgeMinutes
}

/**
 * Clear auto-save from localStorage
 * 
 * Used after successful recovery or explicit user discard
 */
export function clearLocalStorage(): void {
  try {
    localStorage.removeItem(AUTOSAVE_KEY)
    localStorage.removeItem(AUTOSAVE_BACKUP_KEY)
  } catch (error) {
    console.error('Failed to clear auto-save:', error)
  }
}

/**
 * Get localStorage usage information
 * 
 * Calculates approximate storage usage for Atomic Rig data
 * 
 * @returns Storage usage stats
 */
export function getStorageUsage(): StorageUsage {
  // localStorage typically has 5MB quota (5 * 1024 * 1024 bytes)
  const totalBytes = 5 * 1024 * 1024
  
  let usedBytes = 0
  
  try {
    // Calculate total size of all localStorage items
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key) {
        const value = localStorage.getItem(key)
        if (value) {
          // Account for key + value + overhead
          usedBytes += key.length + value.length
        }
      }
    }
    
    // Add small overhead per item (approximate)
    usedBytes += localStorage.length * 50
    
    const percentage = (usedBytes / totalBytes) * 100
    
    return {
      used: usedBytes,
      total: totalBytes,
      percentage: Math.min(percentage, 100)
    }
  } catch {
    // Error calculating storage - return default values
    return {
      used: 0,
      total: totalBytes,
      percentage: 0
    }
  }
}

/**
 * Format bytes to human-readable string
 * 
 * @param bytes - Number of bytes
 * @returns Formatted string (e.g., "1.5 MB")
 */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Bytes'
  
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i]
}

/**
 * Check if localStorage is available
 * 
 * Some browsers (Safari private mode) disable localStorage
 * 
 * @returns True if localStorage is available
 */
export function isLocalStorageAvailable(): boolean {
  try {
    const test = '__storage_test__'
    localStorage.setItem(test, test)
    localStorage.removeItem(test)
    return true
  } catch {
    return false
  }
}

/**
 * Get auto-save age in human-readable format
 * 
 * @param timestamp - ISO 8601 timestamp
 * @returns Human-readable age (e.g., "2 minutes ago")
 */
export function getAutoSaveAge(timestamp: string): string {
  const saveTime = new Date(timestamp).getTime()
  const now = Date.now()
  const ageMs = now - saveTime
  
  const seconds = Math.floor(ageMs / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  
  if (days > 0) {
    return `${days} day${days > 1 ? 's' : ''} ago`
  } else if (hours > 0) {
    return `${hours} hour${hours > 1 ? 's' : ''} ago`
  } else if (minutes > 0) {
    return `${minutes} minute${minutes > 1 ? 's' : ''} ago`
  } else {
    return 'just now'
  }
}
