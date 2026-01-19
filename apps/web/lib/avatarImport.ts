/**
 * Avatar Import - Import avatar from JSON file
 * 
 * Handles file reading, validation, and error reporting
 */

import type { Avatar } from './avatarSchema'
import { deserializeAvatar } from './avatarSerializer'
import { getBit } from './bitCatalog'
import { getJoint, BipedalSkeletonV1 } from './skeleton'

/**
 * Validation result with detailed error information
 */
export interface ValidationResult {
  valid: boolean
  errors: string[]
  warnings: string[]
  missingBits?: string[]
  invalidJoints?: string[]
  avatar?: Avatar
}

/**
 * Import avatar from JSON file
 * 
 * Reads file contents and deserializes to Avatar object
 * 
 * @param file - File object from file input or drag-and-drop
 * @returns Promise resolving to Avatar object
 * @throws Error if file reading or parsing fails
 */
export async function importAvatarJSON(file: File): Promise<Avatar> {
  return new Promise((resolve, reject) => {
    // Validate file type
    if (!file.name.endsWith('.json')) {
      reject(new Error('Invalid file type. Please select a JSON file.'))
      return
    }
    
    // Check file size (warn if > 10MB)
    const maxSize = 10 * 1024 * 1024 // 10MB
    if (file.size > maxSize) {
      reject(new Error('File too large (> 10MB). Avatar files should be much smaller.'))
      return
    }
    
    const reader = new FileReader()
    
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string
        if (!text) {
          reject(new Error('Failed to read file contents'))
          return
        }
        
        // Deserialize and validate
        const avatar = deserializeAvatar(text)
        resolve(avatar)
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error'
        reject(new Error(`Failed to parse avatar: ${errorMessage}`))
      }
    }
    
    reader.onerror = () => {
      reject(new Error('Failed to read file'))
    }
    
    // Read file as text
    reader.readAsText(file)
  })
}

/**
 * Validate imported avatar against current catalog and skeleton
 * 
 * Checks for missing bits, invalid joints, and schema compatibility
 * 
 * @param avatar - Deserialized avatar to validate
 * @returns Detailed validation result
 */
export function validateImportedAvatar(avatar: Avatar): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []
  const missingBits: string[] = []
  const invalidJoints: string[] = []
  
  // Check schema version compatibility
  if (avatar.version !== '1.0') {
    warnings.push(`Avatar uses schema version ${avatar.version}. Current version is 1.0. Some features may not work correctly.`)
  }
  
  // Check skeleton type
  if (avatar.skeletonType !== 'bipedal_v1') {
    errors.push(`Avatar requires skeleton type "${avatar.skeletonType}". Only "bipedal_v1" is currently supported.`)
  }
  
  // Validate all bits
  for (const bit of avatar.bits) {
    // Check if bit exists in catalog
    const bitDef = getBit(bit.bitId)
    if (!bitDef) {
      missingBits.push(bit.bitId)
      warnings.push(`Bit "${bit.bitId}" not found in catalog`)
    }
    
    // Check if joint exists in skeleton
    const joint = getJoint(BipedalSkeletonV1, bit.jointId)
    if (!joint) {
      invalidJoints.push(bit.jointId)
      warnings.push(`Joint "${bit.jointId}" not found in skeleton`)
    }
  }
  
  // Add summary warnings
  if (missingBits.length > 0) {
    warnings.push(`${missingBits.length} bit(s) not found in catalog and will be skipped`)
  }
  
  if (invalidJoints.length > 0) {
    warnings.push(`${invalidJoints.length} invalid joint reference(s) will be skipped`)
  }
  
  // Determine overall validity
  const valid = errors.length === 0
  
  return {
    valid,
    errors,
    warnings,
    missingBits: missingBits.length > 0 ? missingBits : undefined,
    invalidJoints: invalidJoints.length > 0 ? invalidJoints : undefined,
    avatar: valid ? avatar : undefined
  }
}

/**
 * Quick validation of JSON string without full deserialization
 * 
 * @param jsonString - JSON string to validate
 * @returns Basic validation result
 */
export function quickValidateJSON(jsonString: string): {
  valid: boolean
  error?: string
} {
  try {
    const parsed = JSON.parse(jsonString)
    
    // Basic structure check
    if (!parsed || typeof parsed !== 'object') {
      return { valid: false, error: 'Invalid JSON structure' }
    }
    
    // Check for required fields
    if (!parsed.version || !parsed.avatarId || !parsed.name) {
      return { valid: false, error: 'Missing required fields (version, avatarId, or name)' }
    }
    
    return { valid: true }
  } catch (error) {
    return {
      valid: false,
      error: error instanceof Error ? error.message : 'Invalid JSON syntax'
    }
  }
}

/**
 * Extract avatar preview info from file without full validation
 * 
 * Useful for showing file info before import confirmation
 * 
 * @param file - File to preview
 * @returns Promise with preview data
 */
export async function getAvatarPreview(file: File): Promise<{
  name: string
  bitCount: number
  lastModified: string
  fileSize: number
} | null> {
  try {
    const avatar = await importAvatarJSON(file)
    
    return {
      name: avatar.name,
      bitCount: avatar.bits.length,
      lastModified: avatar.lastModified,
      fileSize: file.size
    }
  } catch {
    return null
  }
}

/**
 * Check if file appears to be a valid avatar JSON by inspecting first few bytes
 * 
 * @param file - File to check
 * @returns Promise resolving to true if likely valid
 */
export async function isLikelyAvatarFile(file: File): Promise<boolean> {
  return new Promise((resolve) => {
    if (!file.name.endsWith('.json')) {
      resolve(false)
      return
    }
    
    const reader = new FileReader()
    
    reader.onload = (event) => {
      const text = event.target?.result as string
      if (!text) {
        resolve(false)
        return
      }
      
      // Quick check for avatar-like structure
      const isValid = text.includes('"avatarId"') && 
                      text.includes('"bits"') && 
                      text.includes('"skeletonType"')
      
      resolve(isValid)
    }
    
    reader.onerror = () => {
      resolve(false)
    }
    
    // Read first 1KB to check structure
    const slice = file.slice(0, 1024)
    reader.readAsText(slice)
  })
}
