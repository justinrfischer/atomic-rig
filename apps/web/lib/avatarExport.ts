/**
 * Avatar Export - Export avatar to JSON file
 * 
 * Handles browser download of avatar JSON with proper formatting
 */

import type { Avatar } from './avatarSchema'
import { serializeAvatar } from './avatarSerializer'
import type { BitInstance } from './avatarStore'
import type { AvatarMetadata } from './avatarSchema'

/**
 * Sanitize filename by removing invalid characters
 * 
 * @param filename - Original filename
 * @returns Sanitized filename safe for downloads
 */
function sanitizeFilename(filename: string): string {
  return filename
    .replace(/[^a-zA-Z0-9-_]/g, '_') // Replace special chars with underscore
    .replace(/_+/g, '_')              // Collapse multiple underscores
    .replace(/^_|_$/g, '')            // Remove leading/trailing underscores
}

/**
 * Generate timestamp string for filename
 * 
 * @returns Timestamp in format YYYYMMDD_HHMMSS
 */
function getTimestampString(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  const seconds = String(now.getSeconds()).padStart(2, '0')
  
  return `${year}${month}${day}_${hours}${minutes}${seconds}`
}

/**
 * Export avatar as JSON file download
 * 
 * Creates a properly formatted JSON file and triggers browser download
 * 
 * @param avatar - Avatar object to export
 * @param customFilename - Optional custom filename (without .json extension)
 * @returns Success status
 */
export function exportAvatarJSON(
  avatar: Avatar,
  customFilename?: string
): { success: boolean; error?: string } {
  try {
    // Serialize avatar to JSON with pretty printing (2-space indent)
    const jsonString = JSON.stringify(avatar, null, 2)
    
    // Create Blob with proper MIME type
    const blob = new Blob([jsonString], { type: 'application/json' })
    
    // Generate filename
    let filename: string
    if (customFilename) {
      filename = `${sanitizeFilename(customFilename)}.json`
    } else {
      const sanitizedName = sanitizeFilename(avatar.name)
      const timestamp = getTimestampString()
      filename = `${sanitizedName}_${timestamp}.json`
    }
    
    // Create temporary download link
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    
    // Trigger download
    document.body.appendChild(link)
    link.click()
    
    // Cleanup
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    
    return { success: true }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    console.error('Export failed:', error)
    return {
      success: false,
      error: `Failed to export avatar: ${errorMessage}`
    }
  }
}

/**
 * Export current avatar from store
 * 
 * Convenience function that serializes and exports in one call
 * 
 * @param avatarId - Avatar ID
 * @param name - Avatar name
 * @param placedBits - Placed bits array
 * @param metadata - Avatar metadata
 * @param createdDate - Creation date
 * @returns Success status
 */
export function exportCurrentAvatar(
  avatarId: string | null,
  name: string,
  placedBits: BitInstance[],
  metadata: AvatarMetadata,
  createdDate: string | null
): { success: boolean; error?: string } {
  try {
    // Serialize current state
    const avatar = serializeAvatar(
      avatarId,
      name,
      placedBits,
      metadata,
      createdDate
    )
    
    // Export
    return exportAvatarJSON(avatar)
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    return {
      success: false,
      error: `Failed to export: ${errorMessage}`
    }
  }
}

/**
 * Get estimated file size for avatar JSON
 * 
 * @param avatar - Avatar to measure
 * @returns Size in bytes
 */
export function getAvatarJSONSize(avatar: Avatar): number {
  try {
    const jsonString = JSON.stringify(avatar)
    // Each character is typically 1 byte in UTF-8 for ASCII
    // For safety, multiply by 2 to account for multi-byte chars
    return jsonString.length * 2
  } catch {
    return 0
  }
}

/**
 * Format file size to human-readable string
 * 
 * @param bytes - Size in bytes
 * @returns Formatted string (e.g., "1.5 KB")
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes'
  
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i]
}
