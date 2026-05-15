import { supabase } from './supabase'

// Bucket names
export const BUCKETS = {
  PUBLIC_BITS: 'public-bits',
  USER_UPLOADS: 'user-uploads',
  THUMBNAILS: 'thumbnails',
  GENERATED_MODELS: 'generated-models'
} as const

// Cache-Control max-age values (seconds) per bucket type, used as defaults in uploadFile.
// Supabase Storage sets Cache-Control: max-age={value} using this field.
// Public bits are immutable once uploaded (versioned by timestamp in filename).
// User and generated assets are private and shorter-lived.
const BUCKET_CACHE_CONTROL: Record<keyof typeof BUCKETS, string> = {
  PUBLIC_BITS: '31536000',    // 1 year — content is immutable (timestamp-versioned)
  USER_UPLOADS: '3600',       // 1 hour
  THUMBNAILS: '86400',        // 24 hours
  GENERATED_MODELS: '3600',   // 1 hour
}

// Storage limits
export const STORAGE_LIMITS = {
  MAX_FILE_SIZE: 50 * 1024 * 1024, // 50MB per file
  MAX_IMAGE_UPLOAD_SIZE: 10 * 1024 * 1024, // 10MB for image-to-3D uploads
  ALLOWED_MODEL_TYPES: ['.glb', '.gltf'],
  ALLOWED_IMAGE_TYPES: ['.jpg', '.jpeg', '.png', '.webp'],
  WARNING_THRESHOLD: 800 * 1024 * 1024, // 800MB - 80% of free tier
  MAX_STORAGE: 1024 * 1024 * 1024 // 1GB free tier limit
}

// Upload file to Supabase Storage
export async function uploadFile(
  bucket: keyof typeof BUCKETS,
  path: string,
  file: File | Blob,
  options?: {
    contentType?: string
    cacheControl?: string
    upsert?: boolean
  }
) {
  const bucketName = BUCKETS[bucket]
  
  const { data, error } = await supabase.storage
    .from(bucketName)
    .upload(path, file, {
      contentType: options?.contentType,
      cacheControl: options?.cacheControl ?? BUCKET_CACHE_CONTROL[bucket],
      upsert: options?.upsert || false
    })

  if (error) throw error
  return data
}

// Get public URL for a file
export function getPublicUrl(bucket: keyof typeof BUCKETS, path: string) {
  const bucketName = BUCKETS[bucket]
  const { data } = supabase.storage
    .from(bucketName)
    .getPublicUrl(path)
  
  return data.publicUrl
}

// Download file
export async function downloadFile(bucket: keyof typeof BUCKETS, path: string) {
  const bucketName = BUCKETS[bucket]
  
  const { data, error } = await supabase.storage
    .from(bucketName)
    .download(path)

  if (error) throw error
  return data
}

// Delete file
export async function deleteFile(bucket: keyof typeof BUCKETS, path: string) {
  const bucketName = BUCKETS[bucket]
  
  const { error } = await supabase.storage
    .from(bucketName)
    .remove([path])

  if (error) throw error
}

// List files in a directory
export async function listFiles(
  bucket: keyof typeof BUCKETS,
  path: string = '',
  options?: {
    limit?: number
    offset?: number
    sortBy?: { column: string; order: 'asc' | 'desc' }
  }
) {
  const bucketName = BUCKETS[bucket]
  
  const { data, error } = await supabase.storage
    .from(bucketName)
    .list(path, options)

  if (error) throw error
  return data
}

// Get storage usage across all buckets
export async function getStorageUsage() {
  try {
    const buckets = Object.values(BUCKETS)
    let totalSize = 0
    const bucketSizes: Record<string, number> = {}

    for (const bucket of buckets) {
      const files = await listFiles(bucket as keyof typeof BUCKETS, '', { limit: 1000 })
      const size = files.reduce((acc, file) => acc + (file.metadata?.size || 0), 0)
      bucketSizes[bucket] = size
      totalSize += size
    }

    const percentUsed = (totalSize / STORAGE_LIMITS.MAX_STORAGE) * 100
    const warningThreshold = (STORAGE_LIMITS.WARNING_THRESHOLD / STORAGE_LIMITS.MAX_STORAGE) * 100

    return {
      totalSize,
      totalSizeGB: (totalSize / (1024 * 1024 * 1024)).toFixed(2),
      percentUsed: percentUsed.toFixed(1),
      bucketSizes,
      isNearLimit: totalSize > STORAGE_LIMITS.WARNING_THRESHOLD,
      warningThreshold,
      maxStorageGB: 1
    }
  } catch (error) {
    console.error('Error getting storage usage:', error)
    throw error
  }
}

// Validate file before upload
export function validateFile(file: File, type: 'model' | 'image' = 'model') {
  const allowedTypes = type === 'model' 
    ? STORAGE_LIMITS.ALLOWED_MODEL_TYPES 
    : STORAGE_LIMITS.ALLOWED_IMAGE_TYPES

  const fileExt = '.' + file.name.split('.').pop()?.toLowerCase()
  
  if (!allowedTypes.includes(fileExt)) {
    throw new Error(`Invalid file type. Allowed: ${allowedTypes.join(', ')}`)
  }

  if (file.size > STORAGE_LIMITS.MAX_FILE_SIZE) {
    throw new Error(`File too large. Max size: ${STORAGE_LIMITS.MAX_FILE_SIZE / (1024 * 1024)}MB`)
  }

  return true
}

// Generate unique file path
export function generateFilePath(userId: string, fileName: string, prefix: string = '') {
  const timestamp = Date.now()
  const sanitized = fileName.replace(/[^a-zA-Z0-9.-]/g, '_')
  return `${prefix}${userId}/${timestamp}_${sanitized}`
}
