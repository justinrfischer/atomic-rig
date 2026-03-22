/**
 * Bit Collection Schema - TypeScript interfaces for bit collection data structure
 * 
 * A Bit Collection is a reusable group of BitInstanceSchema entries that can be
 * applied to an avatar as a unit. It sits between individual bits and full avatars
 * in the hierarchy. Example: a "Mech Hand" collection containing 15+ bits across
 * all finger bones.
 * 
 * Version: 1.0
 */

import { type BitInstanceSchema, type Transform, type Material } from './avatarSchema'
import { hasBone } from './skeleton'

// Re-export for convenience
export type { BitInstanceSchema, Transform, Material }

/**
 * BitCollectionSchema - Complete bit collection data structure
 * 
 * Stored as JSONB in the `bit_collections.data` column
 */
export interface BitCollectionSchema {
  version: string                    // Schema version (e.g., "1.0")
  collectionId: string               // Unique collection ID (UUID v4)
  name: string                       // User-defined collection name
  description: string                // Optional description
  skeletonType: 'bipedal_v1'        // Skeleton type (extensible for future types)
  rootBone: string                   // Topmost bone in the collection (e.g., "LeftHand")
  bits: BitInstanceSchema[]          // Array of bit instances in this collection
  tags: string[]                     // User-defined tags for searching/filtering
  thumbnail: string | null           // Data URL (base64) or cloud URL
  createdDate: string                // ISO 8601 timestamp
  lastModified: string               // ISO 8601 timestamp
}

/**
 * BitCollectionSummary - Lightweight summary for listing collections
 * 
 * Returned by GET /api/bit-collections (without full bit data)
 */
export interface BitCollectionSummary {
  id: string                         // Database row ID (UUID)
  collectionId: string               // Collection schema ID
  name: string
  description: string
  rootBone: string
  bitCount: number
  tags: string[]
  thumbnail: string | null
  /** Catalog thumbnail URLs for each bit — used to render a mosaic when no composite thumbnail exists. */
  bitThumbnails: string[]
  /** All bit IDs in the collection — used by the thumbnail updater to generate the mosaic server-side. */
  bitIds?: string[]
  /** Full bit instance data (bitId + jointId + transform) for 3D positioned thumbnail renders. */
  bits?: Array<{ bitId: string; jointId: string; transform: { position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number] } }>
  createdDate: string
  lastModified: string
}

/**
 * CollectionValidationError - Describes a validation error
 */
export interface CollectionValidationError {
  field: string
  message: string
  value?: unknown
  severity: 'error' | 'warning'      // Warnings don't block saving (e.g., missing bit in catalog)
}

/**
 * CollectionValidationResult - Result of schema validation
 */
export interface CollectionValidationResult {
  valid: boolean
  errors: CollectionValidationError[]
  warnings: CollectionValidationError[]
  collection?: BitCollectionSchema
}

/**
 * Supported schema versions for bit collections
 */
export const COLLECTION_SUPPORTED_VERSIONS = ['1.0'] as const
export const COLLECTION_CURRENT_VERSION = '1.0' as const

/**
 * Validate a bit collection schema
 * 
 * Performs runtime validation of collection data.
 * Errors block saving; warnings allow saving but notify the user.
 */
export function validateBitCollection(json: unknown): CollectionValidationResult {
  const errors: CollectionValidationError[] = []
  const warnings: CollectionValidationError[] = []

  if (typeof json !== 'object' || json === null) {
    return {
      valid: false,
      errors: [{ field: 'root', message: 'Collection data must be an object', severity: 'error' }],
      warnings: []
    }
  }

  const data = json as Record<string, unknown>

  // Validate version
  if (typeof data.version !== 'string') {
    errors.push({ field: 'version', message: 'version must be a string', value: data.version, severity: 'error' })
  } else if (!(COLLECTION_SUPPORTED_VERSIONS as readonly string[]).includes(data.version)) {
    errors.push({
      field: 'version',
      message: `Unsupported version: ${data.version}. Supported: ${COLLECTION_SUPPORTED_VERSIONS.join(', ')}`,
      value: data.version,
      severity: 'error'
    })
  }

  // Validate required string fields
  if (typeof data.collectionId !== 'string' || !data.collectionId) {
    errors.push({ field: 'collectionId', message: 'collectionId must be a non-empty string', value: data.collectionId, severity: 'error' })
  }
  if (typeof data.name !== 'string' || !data.name) {
    errors.push({ field: 'name', message: 'name must be a non-empty string', value: data.name, severity: 'error' })
  }
  if (typeof data.description !== 'string') {
    // Description can be empty string but must be a string
    errors.push({ field: 'description', message: 'description must be a string', value: data.description, severity: 'error' })
  }

  // Validate skeletonType
  if (typeof data.skeletonType === 'string' && data.skeletonType !== 'bipedal_v1') {
    errors.push({
      field: 'skeletonType',
      message: `Unsupported skeleton type: ${data.skeletonType}`,
      value: data.skeletonType,
      severity: 'error'
    })
  }

  // Validate rootBone
  if (typeof data.rootBone !== 'string' || !data.rootBone) {
    errors.push({ field: 'rootBone', message: 'rootBone must be a non-empty string', value: data.rootBone, severity: 'error' })
  } else if (!hasBone(data.rootBone)) {
    warnings.push({
      field: 'rootBone',
      message: `Root bone "${data.rootBone}" not found in skeleton. Collection may not apply correctly.`,
      value: data.rootBone,
      severity: 'warning'
    })
  }

  // Validate bits array
  if (!Array.isArray(data.bits)) {
    errors.push({ field: 'bits', message: 'bits must be an array', value: data.bits, severity: 'error' })
  } else if (data.bits.length === 0) {
    errors.push({ field: 'bits', message: 'Collection must contain at least one bit', severity: 'error' })
  } else {
    data.bits.forEach((bit: unknown, index: number) => {
      const prefix = `bits[${index}]`

      if (typeof bit !== 'object' || bit === null) {
        errors.push({ field: prefix, message: 'bit must be an object', value: bit, severity: 'error' })
        return
      }

      const b = bit as Record<string, unknown>

      // Required string fields
      if (typeof b.instanceId !== 'string') {
        errors.push({ field: `${prefix}.instanceId`, message: 'instanceId must be a string', value: b.instanceId, severity: 'error' })
      }
      if (typeof b.bitId !== 'string') {
        errors.push({ field: `${prefix}.bitId`, message: 'bitId must be a string', value: b.bitId, severity: 'error' })
      }
      if (typeof b.jointId !== 'string') {
        errors.push({ field: `${prefix}.jointId`, message: 'jointId must be a string', value: b.jointId, severity: 'error' })
      } else if (!hasBone(b.jointId)) {
        warnings.push({
          field: `${prefix}.jointId`,
          message: `Joint "${b.jointId}" not found in skeleton`,
          value: b.jointId,
          severity: 'warning'
        })
      }

      // Validate transform
      if (typeof b.transform !== 'object' || b.transform === null) {
        errors.push({ field: `${prefix}.transform`, message: 'transform must be an object', value: b.transform, severity: 'error' })
      } else {
        const t = b.transform as Record<string, unknown>
        validateVector3(t.position, `${prefix}.transform.position`, 'position', errors)
        validateVector3(t.rotation, `${prefix}.transform.rotation`, 'rotation', errors)
        validateVector3(t.scale, `${prefix}.transform.scale`, 'scale', errors)
      }

      // Validate material (MaterialChannels format — albedo/roughness/metalness/emission channels)
      if (typeof b.material !== 'object' || b.material === null) {
        errors.push({ field: `${prefix}.material`, message: 'material must be an object', value: b.material, severity: 'error' })
      } else {
        const m = b.material as Record<string, unknown>

        // Detect legacy format (materialId / colorTint) and reject with a clear message
        if ('materialId' in m || 'colorTint' in m) {
          errors.push({
            field: `${prefix}.material`,
            message: 'material uses legacy format (materialId/colorTint). Migrate to MaterialChannels before saving.',
            value: m,
            severity: 'error'
          })
        } else {
          // albedo channel
          if (typeof m.albedo !== 'object' || m.albedo === null) {
            errors.push({ field: `${prefix}.material.albedo`, message: 'material.albedo must be an object', value: m.albedo, severity: 'error' })
          } else {
            validateVector3(
              (m.albedo as Record<string, unknown>).color,
              `${prefix}.material.albedo.color`,
              'albedo.color',
              errors
            )
          }

          // roughness channel
          if (typeof m.roughness !== 'object' || m.roughness === null) {
            errors.push({ field: `${prefix}.material.roughness`, message: 'material.roughness must be an object', value: m.roughness, severity: 'error' })
          } else if (typeof (m.roughness as Record<string, unknown>).value !== 'number') {
            errors.push({ field: `${prefix}.material.roughness.value`, message: 'material.roughness.value must be a number', value: (m.roughness as Record<string, unknown>).value, severity: 'error' })
          }

          // metalness channel
          if (typeof m.metalness !== 'object' || m.metalness === null) {
            errors.push({ field: `${prefix}.material.metalness`, message: 'material.metalness must be an object', value: m.metalness, severity: 'error' })
          } else if (typeof (m.metalness as Record<string, unknown>).value !== 'number') {
            errors.push({ field: `${prefix}.material.metalness.value`, message: 'material.metalness.value must be a number', value: (m.metalness as Record<string, unknown>).value, severity: 'error' })
          }

          // emission channel
          if (typeof m.emission !== 'object' || m.emission === null) {
            errors.push({ field: `${prefix}.material.emission`, message: 'material.emission must be an object', value: m.emission, severity: 'error' })
          } else {
            const emission = m.emission as Record<string, unknown>
            validateVector3(emission.color, `${prefix}.material.emission.color`, 'emission.color', errors)
            if (typeof emission.intensity !== 'number') {
              errors.push({ field: `${prefix}.material.emission.intensity`, message: 'material.emission.intensity must be a number', value: emission.intensity, severity: 'error' })
            }
          }

          // presetId must be string or null
          if (m.presetId !== null && typeof m.presetId !== 'string') {
            errors.push({ field: `${prefix}.material.presetId`, message: 'material.presetId must be a string or null', value: m.presetId, severity: 'error' })
          }
        }
      }
    })
  }

  // Validate tags
  if (!Array.isArray(data.tags)) {
    errors.push({ field: 'tags', message: 'tags must be an array', value: data.tags, severity: 'error' })
  } else if (!data.tags.every((t: unknown) => typeof t === 'string')) {
    errors.push({ field: 'tags', message: 'all tags must be strings', value: data.tags, severity: 'error' })
  }

  // Validate thumbnail (optional)
  if (data.thumbnail !== null && data.thumbnail !== undefined && typeof data.thumbnail !== 'string') {
    errors.push({ field: 'thumbnail', message: 'thumbnail must be a string or null', value: data.thumbnail, severity: 'error' })
  }

  // Validate timestamps
  if (typeof data.createdDate !== 'string') {
    errors.push({ field: 'createdDate', message: 'createdDate must be a string', value: data.createdDate, severity: 'error' })
  }
  if (typeof data.lastModified !== 'string') {
    errors.push({ field: 'lastModified', message: 'lastModified must be a string', value: data.lastModified, severity: 'error' })
  }

  const hasErrors = errors.length > 0
  return {
    valid: !hasErrors,
    errors,
    warnings,
    collection: hasErrors ? undefined : (data as unknown as BitCollectionSchema)
  }
}

/**
 * Helper: validate a [number, number, number] vector
 */
function validateVector3(
  vec: unknown,
  field: string,
  label: string,
  errors: CollectionValidationError[]
): void {
  if (!Array.isArray(vec) || vec.length !== 3 || !vec.every((n: unknown) => typeof n === 'number' && !isNaN(n))) {
    errors.push({
      field,
      message: `${label} must be an array of 3 valid numbers`,
      value: vec,
      severity: 'error'
    })
  }
}

/**
 * Create a default/empty bit collection
 */
export function createDefaultBitCollection(name: string = 'Untitled Collection'): BitCollectionSchema {
  const now = new Date().toISOString()

  return {
    version: COLLECTION_CURRENT_VERSION,
    collectionId: '',  // Will be set by the manager
    name,
    description: '',
    skeletonType: 'bipedal_v1',
    rootBone: '',
    bits: [],
    tags: [],
    thumbnail: null,
    createdDate: now,
    lastModified: now
  }
}
