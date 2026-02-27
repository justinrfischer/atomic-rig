/**
 * Storage Monitor - Track localStorage usage and provide warnings
 * 
 * Monitors storage quota and provides utilities for management
 */

/**
 * Storage usage information
 */
export interface StorageUsage {
  used: number        // Bytes used
  total: number       // Total available (estimate)
  percentage: number  // 0-100
  available: number   // Bytes available
  isNearLimit: boolean // > 80% used
  isCritical: boolean  // > 95% used
}

/**
 * Get localStorage usage estimate
 * 
 * Note: Browsers don't provide exact quota info, so we estimate based on typical limits
 * - Most browsers: 5-10MB per origin
 * - We assume 5MB (5,242,880 bytes) as conservative estimate
 * 
 * @returns Storage usage information
 */
export function getStorageUsage(): StorageUsage {
  const ESTIMATED_TOTAL = 5 * 1024 * 1024 // 5MB estimate
  
  let used = 0
  
  try {
    // Calculate total size of all localStorage items
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key) continue
      
      const value = localStorage.getItem(key)
      if (!value) continue
      
      // UTF-16 encoding = 2 bytes per character
      used += (key.length + value.length) * 2
    }
  } catch (error) {
    console.error('Failed to calculate storage usage:', error)
  }
  
  const available = Math.max(0, ESTIMATED_TOTAL - used)
  const percentage = (used / ESTIMATED_TOTAL) * 100
  
  return {
    used,
    total: ESTIMATED_TOTAL,
    percentage: Math.min(100, percentage),
    available,
    isNearLimit: percentage > 80,
    isCritical: percentage > 95
  }
}

/**
 * Format bytes as human-readable string
 * 
 * @param bytes - Number of bytes
 * @param decimals - Number of decimal places
 * @returns Formatted string (e.g., "1.5 MB")
 */
export function formatBytes(bytes: number, decimals: number = 1): string {
  if (bytes === 0) return '0 Bytes'
  
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  
  return `${(bytes / Math.pow(k, i)).toFixed(decimals)} ${sizes[i]}`
}

/**
 * Get storage breakdown by key prefix
 * 
 * Shows which parts of the app are using storage
 * 
 * @returns Map of prefix to size in bytes
 */
export function getStorageBreakdown(): Map<string, number> {
  const breakdown = new Map<string, number>()
  
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key) continue
      
      const value = localStorage.getItem(key)
      if (!value) continue
      
      // Determine prefix (up to first underscore)
      const prefix = key.includes('_') ? key.split('_')[0] : key
      
      const size = (key.length + value.length) * 2
      breakdown.set(prefix, (breakdown.get(prefix) || 0) + size)
    }
  } catch (error) {
    console.error('Failed to get storage breakdown:', error)
  }
  
  return breakdown
}

/**
 * Check if there's enough space for an operation
 * 
 * @param estimatedBytes - Estimated bytes needed
 * @param safetyMargin - Additional margin (0-1, default 0.1 = 10%)
 * @returns True if enough space available
 */
export function hasEnoughSpace(
  estimatedBytes: number,
  safetyMargin: number = 0.1
): boolean {
  const usage = getStorageUsage()
  const requiredWithMargin = estimatedBytes * (1 + safetyMargin)
  
  return usage.available >= requiredWithMargin
}

/**
 * Estimate size of an object when serialized
 * 
 * @param obj - Object to estimate
 * @returns Estimated size in bytes
 */
export function estimateObjectSize(obj: unknown): number {
  try {
    const json = JSON.stringify(obj)
    return json.length * 2 // UTF-16 encoding
  } catch {
    return 0
  }
}

/**
 * Clear old auto-save backups to free space
 * 
 * Removes auto-save backups while keeping the latest one
 * 
 * @returns Number of bytes freed
 */
export function clearOldAutoSaveBackups(): number {
  let bytesFreed = 0
  
  try {
    const backupKeys: string[] = []
    
    // Find all backup keys
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.startsWith('atomicrig_autosave_backup_')) {
        backupKeys.push(key)
      }
    }
    
    // Sort by timestamp (oldest first)
    backupKeys.sort()
    
    // Keep only the latest backup, remove the rest
    if (backupKeys.length > 1) {
      for (let i = 0; i < backupKeys.length - 1; i++) {
        const key = backupKeys[i]
        const value = localStorage.getItem(key)
        
        if (value) {
          bytesFreed += (key.length + value.length) * 2
        }
        
        localStorage.removeItem(key)
      }
    }
  } catch (error) {
    console.error('Failed to clear old backups:', error)
  }
  
  return bytesFreed
}

/**
 * Get storage warning message
 * 
 * @returns Warning message or null if no warning needed
 */
export function getStorageWarning(): string | null {
  const usage = getStorageUsage()
  
  if (usage.isCritical) {
    return `Storage critically low! Using ${usage.percentage.toFixed(0)}% (${formatBytes(usage.used)} / ${formatBytes(usage.total)}). Delete old avatars to free space.`
  }
  
  if (usage.isNearLimit) {
    return `Storage usage high: ${usage.percentage.toFixed(0)}% (${formatBytes(usage.used)} / ${formatBytes(usage.total)}). Consider deleting old avatars.`
  }
  
  return null
}

/**
 * Test if localStorage is available and working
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
 * Storage event listener callback
 */
export type StorageChangeCallback = (usage: StorageUsage) => void

/**
 * Monitor storage changes
 * 
 * Creates a periodic monitor that checks storage usage
 * 
 * @param callback - Called when storage usage changes significantly
 * @param intervalMs - Check interval in milliseconds
 * @returns Cleanup function to stop monitoring
 */
export function monitorStorage(
  callback: StorageChangeCallback,
  intervalMs: number = 10000 // 10 seconds
): () => void {
  let lastPercentage = 0
  
  // Initial check
  const initialUsage = getStorageUsage()
  lastPercentage = initialUsage.percentage
  callback(initialUsage)
  
  // Periodic check
  const intervalId = setInterval(() => {
    const usage = getStorageUsage()
    
    // Only callback if percentage changed by more than 1%
    if (Math.abs(usage.percentage - lastPercentage) > 1) {
      lastPercentage = usage.percentage
      callback(usage)
    }
  }, intervalMs)
  
  // Return cleanup function
  return () => {
    clearInterval(intervalId)
  }
}

/**
 * Get recommendations for freeing storage space
 * 
 * @returns Array of recommended actions
 */
export function getStorageRecommendations(): string[] {
  const recommendations: string[] = []
  const usage = getStorageUsage()
  
  if (usage.percentage < 50) {
    return recommendations // No recommendations needed
  }
  
  // Get breakdown
  const breakdown = getStorageBreakdown()
  
  // Check avatar collection size
  const avatarSize = breakdown.get('atomicrig_avatar') || 0
  if (avatarSize > usage.used * 0.5) {
    recommendations.push('Delete old avatars from the gallery')
  }
  
  // Check auto-save backups
  const autoSaveSize = breakdown.get('atomicrig_autosave') || 0
  if (autoSaveSize > usage.used * 0.2) {
    recommendations.push('Clear old auto-save backups')
  }
  
  // General recommendations
  if (usage.isNearLimit) {
    recommendations.push('Export important avatars to JSON files')
    recommendations.push('Clear browser cache and localStorage for this site')
  }
  
  return recommendations
}
