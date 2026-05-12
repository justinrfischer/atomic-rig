/**
 * Avatar Schema - TypeScript interfaces for avatar data structure
 * 
 * Defines the complete avatar data model matching PRD specification (Section 3.5)
 * Supports JSON serialization/deserialization and validation
 *
 * Version: 1.0  (material channels upgraded from legacy format)
 */

export type { MaterialChannels, SavedMaterial, LegacyMaterial, RGBColor, ProceduralMap } from './materialTypes'

/**
 * AvatarMetadata - Additional information about the avatar
 */
export interface AvatarMetadata {
  tags: string[]                     // User-defined tags (e.g., ["robot", "industrial", "blue"])
  description: string                // Optional user description
  thumbnail: string | null           // Data URL (base64) or cloud URL (Phase 3)
  isPublic: boolean                  // Public gallery visibility (Phase 3 feature)
  remixedFrom: string | null         // Original avatar ID if remixed (Phase 3 feature)
}

/**
 * Transform - Position, rotation, and scale for a bit instance
 */
export interface Transform {
  position: [number, number, number] // X, Y, Z position (world space or joint-relative)
  rotation: [number, number, number] // X, Y, Z rotation in radians
  scale: [number, number, number]    // X, Y, Z scale multipliers
}

/**
 * Material - Material properties for a bit instance
 * This is now an alias for MaterialChannels (the full PBR channel map).
 * Legacy format ({ materialId, colorTint, roughnessOverride, emissiveIntensity })
 * is detected and migrated by the serializer on load.
 */
export type { MaterialChannels as Material } from './materialTypes'

/**
 * BitInstance - A bit placed on the avatar at a specific joint
 *
 * This is the schema format for serialization (matches PRD spec)
 * Note: This differs from the runtime store format in avatarStore.ts
 */
export interface BitInstanceSchema {
  instanceId: string          // Unique instance ID (UUID v4)
  bitId: string              // Reference to BitDefinition.id in catalog
  jointId: string            // Joint this bit is attached to
  transform: Transform       // Position, rotation, scale
  material: import('./materialTypes').MaterialChannels  // Full PBR material channels
  sourceCollectionId?: string // ID of the BitCollection this bit came from (if any)
  materialLoadedFromGlb?: boolean  // true = material is authoritative; skip GLB readback on select
}

/**
 * AppliedCollectionRef - Avatar-level record of an applied bit collection
 *
 * Stored in Avatar.appliedCollections to enable update detection and accept/decline flow.
 * Each entry corresponds to one application of a collection (by schema collectionId).
 */
export interface AppliedCollectionRef {
  dbId: string                  // bit_collections.id (DB row UUID) — used to fetch updates
  collectionId: string          // BitCollectionSchema.collectionId — matches sourceCollectionId on bits
  name: string                  // Name snapshot at time of application
  snapshotLastModified: string  // collection.lastModified when applied — baseline for update detection
  appliedAt: string             // ISO 8601 timestamp of when user applied this collection
  mirrored?: boolean            // Whether it was applied mirrored
}

/**
 * Avatar - Complete avatar data structure
 * 
 * This is the top-level schema for avatar JSON files
 */
export interface Avatar {
  version: string                    // Schema version (e.g., "1.0")
  avatarId: string                   // Unique avatar ID (UUID v4)
  name: string                       // User-defined avatar name
  skeletonType: 'bipedal_v1'        // Skeleton type (extensible for future types)
  createdDate: string                // ISO 8601 timestamp
  lastModified: string               // ISO 8601 timestamp
  bits: BitInstanceSchema[]          // Array of placed bits
  metadata: AvatarMetadata           // Additional avatar information
  savedMaterials?: import('./materialTypes').SavedMaterial[]  // Saved named materials
  appliedCollections?: AppliedCollectionRef[]  // Collections currently applied to this avatar
}

/**
 * ValidationError - Describes a schema validation error
 */
export interface ValidationError {
  field: string              // Field that failed validation
  message: string            // Human-readable error message
  value?: unknown            // The invalid value (for debugging)
}

/**
 * ValidationResult - Result of schema validation
 */
export interface ValidationResult {
  valid: boolean
  errors: ValidationError[]
  avatar?: Avatar            // Parsed avatar if valid
}

/**
 * Supported schema versions
 */
export const SUPPORTED_VERSIONS = ['1.0'] as const
export const CURRENT_VERSION = '1.0' as const

/**
 * Check if a schema version is valid and supported
 */
export function isValidVersion(version: string): boolean {
  return (SUPPORTED_VERSIONS as readonly string[]).includes(version)
}

/**
 * Validate avatar schema structure
 * 
 * Performs runtime validation of avatar data against the schema
 * Returns validation result with errors if invalid
 */
export function validateAvatarSchema(json: unknown): ValidationResult {
  const errors: ValidationError[] = []

  // Check if json is an object
  if (typeof json !== 'object' || json === null) {
    return {
      valid: false,
      errors: [{ field: 'root', message: 'Avatar data must be an object' }]
    }
  }

  const data = json as Record<string, unknown>

  // Validate version
  if (typeof data.version !== 'string') {
    errors.push({ field: 'version', message: 'version must be a string', value: data.version })
  } else if (!isValidVersion(data.version)) {
    errors.push({ 
      field: 'version', 
      message: `Unsupported schema version: ${data.version}. Supported versions: ${SUPPORTED_VERSIONS.join(', ')}`,
      value: data.version 
    })
  }

  // Validate required string fields
  const requiredStringFields: (keyof Avatar)[] = ['avatarId', 'name', 'skeletonType', 'createdDate', 'lastModified']
  for (const field of requiredStringFields) {
    if (typeof data[field] !== 'string') {
      errors.push({ field, message: `${field} must be a string`, value: data[field] })
    }
  }

  // Validate skeletonType
  if (typeof data.skeletonType === 'string' && data.skeletonType !== 'bipedal_v1') {
    errors.push({ 
      field: 'skeletonType', 
      message: `Unsupported skeleton type: ${data.skeletonType}. Currently only 'bipedal_v1' is supported.`,
      value: data.skeletonType 
    })
  }

  // Validate bits array
  if (!Array.isArray(data.bits)) {
    errors.push({ field: 'bits', message: 'bits must be an array', value: data.bits })
  } else {
    // Validate each bit instance
    data.bits.forEach((bit: unknown, index: number) => {
      const bitPrefix = `bits[${index}]`
      
      // Type guard: check if bit is an object
      if (typeof bit !== 'object' || bit === null) {
        errors.push({ field: bitPrefix, message: 'bit must be an object', value: bit })
        return
      }
      
      const bitObj = bit as Record<string, unknown>
      
      if (typeof bitObj.instanceId !== 'string') {
        errors.push({ field: `${bitPrefix}.instanceId`, message: 'instanceId must be a string', value: bitObj.instanceId })
      }
      if (typeof bitObj.bitId !== 'string') {
        errors.push({ field: `${bitPrefix}.bitId`, message: 'bitId must be a string', value: bitObj.bitId })
      }
      if (typeof bitObj.jointId !== 'string') {
        errors.push({ field: `${bitPrefix}.jointId`, message: 'jointId must be a string', value: bitObj.jointId })
      }

      // Validate transform
      if (typeof bitObj.transform !== 'object' || bitObj.transform === null) {
        errors.push({ field: `${bitPrefix}.transform`, message: 'transform must be an object', value: bitObj.transform })
      } else {
        const transform = bitObj.transform as Record<string, unknown>
        const validateVector3 = (vec: unknown, name: string) => {
          if (!Array.isArray(vec) || vec.length !== 3 || !vec.every((n: unknown) => typeof n === 'number')) {
            errors.push({ 
              field: `${bitPrefix}.transform.${name}`, 
              message: `${name} must be an array of 3 numbers`, 
              value: vec 
            })
          }
        }
        validateVector3(transform.position, 'position')
        validateVector3(transform.rotation, 'rotation')
        validateVector3(transform.scale, 'scale')
      }

      // Validate material — accept both new MaterialChannels and legacy format
      if (typeof bitObj.material !== 'object' || bitObj.material === null) {
        errors.push({ field: `${bitPrefix}.material`, message: 'material must be an object', value: bitObj.material })
      } else {
        const material = bitObj.material as Record<string, unknown>
        // Legacy format: has materialId key → will be migrated on hydration
        const isLegacy = 'materialId' in material
        // New format: must have albedo key
        const isNewFormat = 'albedo' in material
        if (!isLegacy && !isNewFormat) {
          errors.push({
            field: `${bitPrefix}.material`,
            message: 'material must have either materialId (legacy) or albedo (new PBR channels)',
            value: material
          })
        }
      }
    })
  }

  // Validate metadata
  if (typeof data.metadata !== 'object' || data.metadata === null) {
    errors.push({ field: 'metadata', message: 'metadata must be an object', value: data.metadata })
  } else {
    const meta = data.metadata as Record<string, unknown>
    
    if (!Array.isArray(meta.tags)) {
      errors.push({ field: 'metadata.tags', message: 'tags must be an array', value: meta.tags })
    } else if (!meta.tags.every((t: unknown) => typeof t === 'string')) {
      errors.push({ field: 'metadata.tags', message: 'all tags must be strings', value: meta.tags })
    }
    
    if (typeof meta.description !== 'string') {
      errors.push({ field: 'metadata.description', message: 'description must be a string', value: meta.description })
    }
    
    if (meta.thumbnail !== null && typeof meta.thumbnail !== 'string') {
      errors.push({ field: 'metadata.thumbnail', message: 'thumbnail must be a string or null', value: meta.thumbnail })
    }
    
    if (typeof meta.isPublic !== 'boolean') {
      errors.push({ field: 'metadata.isPublic', message: 'isPublic must be a boolean', value: meta.isPublic })
    }
    
    if (meta.remixedFrom !== null && typeof meta.remixedFrom !== 'string') {
      errors.push({ field: 'metadata.remixedFrom', message: 'remixedFrom must be a string or null', value: meta.remixedFrom })
    }
  }

  // Return validation result
  if (errors.length > 0) {
    return { valid: false, errors }
  }

  // Type assertion: at this point we've validated all fields
  return { 
    valid: true, 
    errors: [],
    avatar: data as unknown as Avatar
  }
}

/**
 * Create a default/empty avatar metadata object
 */
export function createDefaultMetadata(): AvatarMetadata {
  return {
    tags: [],
    description: '',
    thumbnail: null,
    isPublic: false,
    remixedFrom: null
  }
}

/**
 * Create a default/empty avatar object
 */
export function createDefaultAvatar(name: string = 'Untitled Avatar'): Avatar {
  const now = new Date().toISOString()
  
  return {
    version: CURRENT_VERSION,
    avatarId: '', // Will be set by serializer
    name,
    skeletonType: 'bipedal_v1',
    createdDate: now,
    lastModified: now,
    bits: [],
    metadata: createDefaultMetadata()
  }
}
