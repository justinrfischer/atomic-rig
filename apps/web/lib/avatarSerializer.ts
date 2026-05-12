/**
 * Avatar Serializer - Convert between runtime state and JSON schema
 * 
 * Handles serialization (store → JSON) and deserialization (JSON → store)
 * Provides schema validation and error handling for data integrity
 */

import { v4 as uuidv4 } from 'uuid'
import { 
  type Avatar, 
  type AvatarMetadata, 
  type BitInstanceSchema,
  validateAvatarSchema,
  CURRENT_VERSION
} from './avatarSchema'
import { type BitInstance } from './avatarStore'
import { useAvatarStore } from './avatarStore'
import { type MaterialChannels, type LegacyMaterial, isLegacyMaterial, defaultChannels } from './materialTypes'
import { presetToChannels } from './materials'
import { getBone, isBoneObjectReady, isSkeletonReady, getActiveSkeleton, getBoneObjects } from './skeleton'
import { getBit, loadStarterBitsClient, loadUserBitsClient } from './bitCatalog'

/**
 * Migrate a legacy material shape to MaterialChannels.
 */
function migrateLegacyMaterial(old: LegacyMaterial): MaterialChannels {
  const channels = presetToChannels(old.materialId)
  // Override albedo with saved colorTint
  channels.albedo = { color: old.colorTint ?? [1, 1, 1] }
  // Override roughness if an override was saved
  if (old.roughnessOverride !== null) {
    channels.roughness = { value: old.roughnessOverride }
  }
  // Override emission intensity
  channels.emission = {
    ...channels.emission,
    intensity: old.emissiveIntensity ?? 0,
  }
  return channels
}

/**
 * Normalise a vec3 that may arrive as [x,y,z] (editor format) or {x,y,z}
 * (MCP format), or may be missing entirely. Returns a guaranteed
 * [number, number, number] tuple so Three.js never sees undefined indices.
 */
function normalizeVec3(v: unknown, def: [number, number, number]): [number, number, number] {
  if (Array.isArray(v) && v.length === 3)
    return [v[0] ?? def[0], v[1] ?? def[1], v[2] ?? def[2]]
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    if ('x' in o || 'y' in o || 'z' in o)
      return [(o.x as number) ?? def[0], (o.y as number) ?? def[1], (o.z as number) ?? def[2]]
  }
  return def
}

/**
 * Normalise a raw material value: migrate legacy format if needed.
 */
function normalizeMaterial(raw: unknown): MaterialChannels {
  if (isLegacyMaterial(raw)) {
    return migrateLegacyMaterial(raw)
  }
  if (raw && typeof raw === 'object' && 'albedo' in raw) {
    return raw as MaterialChannels
  }
  // Fallback
  return defaultChannels(null)
}

/**
 * Serialize avatar from runtime store state to JSON schema format
 * 
 * @param avatarId - Current avatar ID (generates new UUID if null)
 * @param name - Avatar name
 * @param placedBits - Array of placed bits from store
 * @param metadata - Avatar metadata
 * @param createdDate - ISO 8601 creation timestamp
 * @returns Complete Avatar object ready for JSON stringification
 */
export function serializeAvatar(
  avatarId: string | null,
  name: string,
  placedBits: BitInstance[],
  metadata: AvatarMetadata,
  createdDate: string | null
): Avatar {
  const now = new Date().toISOString()
  
  // Generate new UUID if creating new avatar
  const finalAvatarId = avatarId || uuidv4()
  
  // Convert runtime BitInstance to schema BitInstanceSchema
  // isDirty is saved explicitly as false so that when the avatar is reloaded the
  // editor can distinguish "already bone-locally placed" bits (isDirty=false)
  // from "needs auto-sizing" bits (isDirty=undefined/true, e.g. MCP-created).
  const bits: BitInstanceSchema[] = placedBits.map(bit => ({
    instanceId: bit.id,
    bitId: bit.bitId,
    jointId: bit.jointId,
    transform: {
      position: bit.transform.position,
      rotation: bit.transform.rotation,
      scale: bit.transform.scale
    },
    material: bit.material,  // MaterialChannels — serialize as-is
    isDirty: false,  // Serialized bits are always clean (bone-local transforms already applied)
    ...(bit.sourceCollectionId ? { sourceCollectionId: bit.sourceCollectionId } : {}),
    ...(bit.materialLoadedFromGlb ? { materialLoadedFromGlb: true } : {})
  }))
  
  // Build complete avatar object
  const avatar: Avatar = {
    version: CURRENT_VERSION,
    avatarId: finalAvatarId,
    name: name || 'Untitled Avatar',
    skeletonType: 'bipedal_v1',
    createdDate: createdDate || now,
    lastModified: now,
    bits,
    metadata: {
      ...metadata,
      tags: metadata.tags || [],
      description: metadata.description || '',
      thumbnail: metadata.thumbnail || null,
      isPublic: metadata.isPublic ?? false,
      remixedFrom: metadata.remixedFrom || null
    },
    savedMaterials: useAvatarStore.getState().savedMaterials,
    ...(useAvatarStore.getState().appliedCollections?.length
      ? { appliedCollections: useAvatarStore.getState().appliedCollections }
      : {}),
  }

  return avatar
}

/**
 * Deserialize avatar from JSON string to Avatar object
 * 
 * @param json - JSON string containing avatar data
 * @returns Validated Avatar object
 * @throws Error if JSON is invalid or schema validation fails
 */
export function deserializeAvatar(json: string): Avatar {
  // Parse JSON with error handling
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch (error) {
    throw new Error(`Failed to parse JSON: ${error instanceof Error ? error.message : 'Unknown error'}`)
  }
  
  // Validate against schema
  const validation = validateAvatarSchema(parsed)
  
  if (!validation.valid) {
    // Format validation errors into readable message
    const errorMessages = validation.errors.map(err => 
      `${err.field}: ${err.message}`
    ).join('; ')
    throw new Error(`Schema validation failed: ${errorMessages}`)
  }
  
  // Type assertion: validation.avatar exists when valid=true
  const avatar = validation.avatar!
  
  // Version migration logic (for future schema versions)
  if (avatar.version !== CURRENT_VERSION) {
    console.warn(`Avatar schema version ${avatar.version} differs from current ${CURRENT_VERSION}. Migration may be needed.`)
    // Future: Implement migration logic here
  }
  
  return avatar
}

/**
 * Hydrate Zustand store with avatar data
 * 
 * Loads deserialized avatar into the runtime store state
 * Validates bits against current catalog and skeleton
 * 
 * @param avatar - Deserialized avatar object
 * @returns Object with warnings about missing bits/joints
 */
export function hydrateStore(avatar: Avatar): {
  success: boolean
  warnings: string[]
  missingBits: string[]
  invalidJoints: string[]
} {
  const warnings: string[] = []
  const missingBits: string[] = []
  const invalidJoints: string[] = []
  
  // Convert schema BitInstanceSchema back to runtime BitInstance
  const validBits: BitInstance[] = []
  
  for (const bit of avatar.bits) {
    // Check if bit exists in catalog
    const bitDef = getBit(bit.bitId)
    if (!bitDef) {
      missingBits.push(bit.bitId)
      warnings.push(`Bit "${bit.bitId}" not found in catalog (will be skipped)`)
      continue
    }
    
    // Check if joint exists in skeleton
    const joint = getBone(bit.jointId)
    if (!joint) {
      invalidJoints.push(bit.jointId)
      warnings.push(`Joint "${bit.jointId}" not found in skeleton (bit will be skipped)`)
      continue
    }
    
    // Convert to runtime format — migrate legacy material if needed.
    // normalizeVec3 also handles MCP-stored {x,y,z} objects and missing fields
    // so TransformableBit never receives undefined at position/rotation/scale[i].
    const t = bit.transform as unknown as Record<string, unknown> | undefined
    const runtimeBit: BitInstance = {
      id: bit.instanceId,
      bitId: bit.bitId,
      jointId: bit.jointId,
      transform: {
        position: normalizeVec3(t?.position, [0, 0, 0]),
        rotation: normalizeVec3(t?.rotation, [0, 0, 0]),
        scale:    normalizeVec3(t?.scale,    [1, 1, 1]),
      },
      material: normalizeMaterial(bit.material),
      // isDirty=false means the bit was saved with correct bone-local transforms and
      // should be applied as-is.  Anything else (undefined = MCP-created, true = needs
      // recalc) triggers auto-sizing in TransformableBit.
      isDirty: (bit as any).isDirty === false ? false : true,
      ...(bit.sourceCollectionId ? { sourceCollectionId: bit.sourceCollectionId } : {}),
      ...(bit.materialLoadedFromGlb ? { materialLoadedFromGlb: true } : {})
    }

    validBits.push(runtimeBit)
  }
  
  // Load into store using the loadAvatar action
  const store = useAvatarStore.getState()
  store.loadAvatar({
    bits: validBits,
    avatarId: avatar.avatarId,
    name: avatar.name,
    metadata: avatar.metadata,
    lastModified: avatar.lastModified,
    createdDate: avatar.createdDate
  })

  // Restore saved materials if present
  if (avatar.savedMaterials && avatar.savedMaterials.length > 0) {
    useAvatarStore.setState({ savedMaterials: avatar.savedMaterials })
  }

  // Restore applied collection refs if present
  if (avatar.appliedCollections && avatar.appliedCollections.length > 0) {
    useAvatarStore.setState({ appliedCollections: avatar.appliedCollections })
  } else {
    useAvatarStore.setState({ appliedCollections: [] })
  }

  return {
    success: true,
    warnings,
    missingBits,
    invalidJoints
  }
}

/**
 * Serialize current store state to JSON string
 * 
 * Convenience function that gets current state and serializes it
 * 
 * @param prettyPrint - If true, formats JSON with indentation
 * @returns JSON string representation of current avatar
 */
export function serializeCurrentAvatar(prettyPrint: boolean = true): string {
  const store = useAvatarStore.getState()
  
  const avatar = serializeAvatar(
    store.avatarId,
    store.avatarName,
    store.placedBits,
    store.avatarMetadata,
    store.createdDate
  )
  
  return JSON.stringify(avatar, null, prettyPrint ? 2 : undefined)
}

/**
 * Wait for skeleton to be initialized before proceeding
 * Critical for avatar loading to work properly
 */
async function waitForSkeleton(timeout: number = 30000): Promise<void> {
  // Fast-path: already ready before we even start waiting.
  if (isSkeletonReady()) return

  return new Promise((resolve, reject) => {
    const startTime = Date.now()
    let settled = false

    function succeed() {
      if (settled) return
      settled = true
      clearInterval(checkInterval)
      if (typeof window !== 'undefined') {
        window.removeEventListener('skeletonBoneObjectsReady', onEvent)
      }
      resolve()
    }

    function fail() {
      if (settled) return
      settled = true
      clearInterval(checkInterval)
      if (typeof window !== 'undefined') {
        window.removeEventListener('skeletonBoneObjectsReady', onEvent)
      }
      reject(new Error(
        `Timeout waiting for skeleton to initialize ` +
        `(activeSkeleton=${getActiveSkeleton() !== null}, boneObjects=${getBoneObjects().size}). ` +
        `Check the browser console for [Skeleton] errors about the GLB file.`
      ))
    }

    // Listen for the event that skeleton.ts fires from setBoneObjects().
    // This resolves the promise the moment bones become available without
    // having to wait for the next 100 ms polling tick.
    function onEvent() {
      try {
        if (isSkeletonReady()) succeed()
      } catch {
        // Skeleton not fully initialised yet despite the event — keep polling.
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('skeletonBoneObjectsReady', onEvent)
    }

    // Fallback polling — handles environments where the event may have already
    // fired before we attached the listener, and guards against edge cases
    // where setBoneObjects runs without firing the event (e.g. SSR).
    const checkInterval = setInterval(() => {
      try {
        // Require BOTH skeleton metadata (activeSkeleton) AND the actual Three.js
        // bone-object map to be populated.  On re-navigations the Viewport is
        // remounted which resets both via resetSkeleton(); without checking
        // boneObjects here we would resolve immediately with stale references and
        // TransformableBit would parent to orphaned Three.js objects.
        if (isSkeletonReady()) {
          succeed()
        } else if (Date.now() - startTime > timeout) {
          fail()
        }
      } catch {
        if (Date.now() - startTime > timeout) fail()
      }
    }, 100)
  })
}

/**
 * Hydrate store with avatar data (async version that waits for skeleton)
 * 
 * Use this in UI code paths where skeleton initialization timing is uncertain.
 * 
 * @param avatar - Avatar to hydrate into store
 * @returns Hydration result with warnings
 */
export async function hydrateStoreAsync(avatar: Avatar): Promise<{
  success: boolean
  warnings: string[]
  missingBits: string[]
  invalidJoints: string[]
}> {
  // Wait for skeleton and warm the full bit catalog before resolving bitIds.
  // loadStarterBitsClient: public endpoint, registers starter bits.
  // loadUserBitsClient: generates signed URLs for user-owned bits, overriding
  //   any raw public-URL entries starter loading may have registered.
  // Both are idempotent and run in parallel with the skeleton wait.
  await Promise.all([waitForSkeleton(), loadStarterBitsClient(), loadUserBitsClient()])

  return hydrateStore(avatar)
}

/**
 * Deserialize and load avatar from JSON string into store
 * 
 * Convenience function that combines deserialize + hydrate
 * 
 * @param json - JSON string containing avatar data
 * @returns Hydration result with warnings
 * @throws Error if deserialization fails
 */
export function loadAvatarFromJSON(json: string): {
  success: boolean
  warnings: string[]
  missingBits: string[]
  invalidJoints: string[]
} {
  const avatar = deserializeAvatar(json)
  return hydrateStore(avatar)
}

/**
 * Create a clean copy of an avatar with new ID (for duplication)
 * 
 * @param avatar - Source avatar to copy
 * @param newName - Name for the duplicated avatar (appends " Copy" if not provided)
 * @returns New avatar with fresh IDs
 */
export function duplicateAvatar(avatar: Avatar, newName?: string): Avatar {
  const now = new Date().toISOString()
  
  // Generate new instance IDs for all bits
  const duplicatedBits: BitInstanceSchema[] = avatar.bits.map(bit => ({
    ...bit,
    instanceId: uuidv4() // New instance ID
  }))
  
  return {
    ...avatar,
    version: CURRENT_VERSION, // Ensure current version
    avatarId: uuidv4(), // New avatar ID
    name: newName || `${avatar.name} Copy`,
    createdDate: now,
    lastModified: now,
    bits: duplicatedBits,
    metadata: {
      ...avatar.metadata,
      thumbnail: null, // Clear thumbnail (will be regenerated)
      remixedFrom: avatar.avatarId // Track original avatar
    }
  }
}

/**
 * Validate avatar JSON without loading into store
 * 
 * Useful for preview/validation before import
 * 
 * @param json - JSON string to validate
 * @returns Validation result with avatar preview if valid
 */
export function validateAvatarJSON(json: string): {
  valid: boolean
  errors: string[]
  avatar?: Avatar
  bitCount?: number
  missingBits?: string[]
  invalidJoints?: string[]
} {
  try {
    const avatar = deserializeAvatar(json)
    
    // Check for missing bits and invalid joints without loading
    const missingBits: string[] = []
    const invalidJoints: string[] = []
    
    for (const bit of avatar.bits) {
      const bitDef = getBit(bit.bitId)
      if (!bitDef) {
        missingBits.push(bit.bitId)
      }
      
      const joint = getBone(bit.jointId)
      if (!joint) {
        invalidJoints.push(bit.jointId)
      }
    }
    
    return {
      valid: true,
      errors: [],
      avatar,
      bitCount: avatar.bits.length,
      missingBits: missingBits.length > 0 ? missingBits : undefined,
      invalidJoints: invalidJoints.length > 0 ? invalidJoints : undefined
    }
  } catch (error) {
    return {
      valid: false,
      errors: [error instanceof Error ? error.message : 'Unknown validation error']
    }
  }
}

/**
 * Create avatar summary for gallery display
 * 
 * Extracts key information without loading full avatar
 * 
 * @param json - JSON string or Avatar object
 * @returns Summary object for gallery cards
 */
export function createAvatarSummary(json: string | Avatar): {
  avatarId: string
  name: string
  thumbnail: string | null
  lastModified: string
  bitCount: number
  createdDate: string
} {
  const avatar = typeof json === 'string' ? deserializeAvatar(json) : json
  
  return {
    avatarId: avatar.avatarId,
    name: avatar.name,
    thumbnail: avatar.metadata.thumbnail,
    lastModified: avatar.lastModified,
    bitCount: avatar.bits.length,
    createdDate: avatar.createdDate
  }
}
