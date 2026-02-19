/**
 * useAutoSave Hook - Auto-save avatar state to localStorage
 * 
 * Periodically saves avatar to localStorage when changes are detected
 */

'use client'

import { useEffect, useRef, useState } from 'react'
import { useAvatarStore } from '../avatarStore'
import { serializeAvatar } from '../avatarSerializer'
import { saveToLocalStorage, getStorageUsage } from '../autoSave'

/**
 * Auto-save hook options
 */
export interface UseAutoSaveOptions {
  intervalMs?: number      // Auto-save interval in milliseconds (default: 60000 = 60 seconds)
  enabled?: boolean        // Enable/disable auto-save (default: true)
  onSave?: () => void      // Callback after successful save
  onError?: (error: string) => void  // Callback on save error
}

/**
 * Auto-save hook return value
 */
export interface UseAutoSaveReturn {
  isSaving: boolean                  // Currently saving
  lastSaveTime: Date | null          // Last successful save timestamp
  storageUsage: number               // Storage usage percentage (0-100)
  triggerSave: () => Promise<void>   // Manually trigger save
}

/**
 * Auto-save hook
 * 
 * Automatically saves avatar to localStorage at specified interval
 * Only saves when isDirty flag is true
 * 
 * @param options - Auto-save configuration
 * @returns Auto-save state and controls
 */
export function useAutoSave(options: UseAutoSaveOptions = {}): UseAutoSaveReturn {
  const {
    intervalMs = 60000,  // Default: 60 seconds
    enabled = true,
    onSave,
    onError
  } = options
  
  const [isSaving, setIsSaving] = useState(false)
  const [lastSaveTime, setLastSaveTime] = useState<Date | null>(null)
  const [storageUsage, setStorageUsage] = useState(0)
  
  const intervalRef = useRef<NodeJS.Timeout | null>(null)
  // Track isSaving in a ref so performSave (called inside a setInterval callback)
  // can check the current value without isSaving needing to be in the effect deps.
  // Having isSaving in the deps caused the interval to be recreated on every save
  // cycle (setIsSaving true→false), which reset the 60-second countdown each time.
  const isSavingRef = useRef(false)
  
  // Get store state
  const isDirty = useAvatarStore((state) => state.isDirty)
  const avatarId = useAvatarStore((state) => state.avatarId)
  const avatarName = useAvatarStore((state) => state.avatarName)
  const placedBits = useAvatarStore((state) => state.placedBits)
  const avatarMetadata = useAvatarStore((state) => state.avatarMetadata)
  const createdDate = useAvatarStore((state) => state.createdDate)
  const markSaved = useAvatarStore((state) => state.markSaved)
  
  /**
   * Perform auto-save operation
   */
  const performSave = async () => {
    // Skip if already saving or not dirty — read from ref so this works inside
    // a setInterval callback without a stale closure on isSaving.
    if (isSavingRef.current || !isDirty) {
      return
    }
    
    isSavingRef.current = true
    setIsSaving(true)
    
    try {
      // Serialize current avatar
      const avatar = serializeAvatar(
        avatarId,
        avatarName,
        placedBits,
        avatarMetadata,
        createdDate
      )
      
      // Save to localStorage
      const result = saveToLocalStorage(avatar)
      
      if (result.success) {
        // Mark as saved in store
        markSaved()
        setLastSaveTime(new Date())
        
        // Update storage usage
        const usage = getStorageUsage()
        setStorageUsage(usage.percentage)
        
        // Call success callback
        if (onSave) {
          onSave()
        }
      } else {
        // Handle save error
        console.error('Auto-save failed:', result.error)
        if (onError && result.error) {
          onError(result.error)
        }
      }
    } catch (error) {
      console.error('Auto-save exception:', error)
      if (onError) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error'
        onError(errorMessage)
      }
    } finally {
      isSavingRef.current = false
      setIsSaving(false)
    }
  }
  
  /**
   * Manually trigger save (for external use)
   */
  const triggerSave = async () => {
    await performSave()
  }
  
  // Set up auto-save interval
  useEffect(() => {
    if (!enabled) {
      return
    }
    
    // Clear existing interval
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
    }
    
    // Set up new interval
    intervalRef.current = setInterval(() => {
      performSave()
    }, intervalMs)
    
    // Update storage usage on mount
    const usage = getStorageUsage()
    setStorageUsage(usage.percentage)
    
    // Cleanup on unmount
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, intervalMs, isDirty])
  
  // Cleanup interval on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
    }
  }, [])
  
  return {
    isSaving,
    lastSaveTime,
    storageUsage,
    triggerSave
  }
}
