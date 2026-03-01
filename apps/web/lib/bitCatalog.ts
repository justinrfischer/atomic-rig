/**
 * Bit Catalog - Temporary catalog of available bits
 * 
 * Using sample glTF models as placeholder bits for testing.
 * These will be replaced with actual mechanical/industrial bits later.
 */

// import { JointType } from './skeleton' // Removed: not exported or used
import { supabase } from './supabase'
import { AttachmentType } from '@/lib/skeletonMapping'

export interface BitDefinition {
  id: string
  name: string
  modelPath: string
  category: 'foundation' | 'joints' | 'plating' | 'specialized' | 'details' | string
  attachmentType: AttachmentType
  description: string
  thumbnailPath?: string
  tags?: string[]
  preferredJointTypes?: string[]
  isCustom?: boolean
  vertexCount?: number
  source?: 'uploaded' | 'marketplace' | 'generated'
  generationJobId?: string
  // Future: dimensions, etc.
}

// Cache for custom bits loaded from Supabase
let customBitsCache: BitDefinition[] = []

/**
 * Temporary bit catalog using sample glTF models
 */
export const BitCatalog: Record<string, BitDefinition> = {
  'damaged-helmet': {
    id: 'damaged-helmet',
    name: 'Damaged Helmet',
    modelPath: '/models/bits/DamagedHelmet.glb',
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/damaged-helmet.png`,
    category: 'foundation',
    attachmentType: 'head',
    description: 'Temporary head bit (sample model)'
  },
  
  'materials-shoe': {
    id: 'materials-shoe',
    name: 'Materials Shoe',
    modelPath: '/models/bits/MaterialsVariantsShoe.glb',
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/materials-shoe.png`,
    category: 'foundation',
    attachmentType: 'foot',
    description: 'Temporary foot bit (sample model)'
  },
  
  'boombox': {
    id: 'boombox',
    name: 'BoomBox',
    modelPath: '/models/bits/BoomBox.glb',
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/boombox.png`,
    category: 'foundation',
    attachmentType: 'torso',
    description: 'Temporary torso bit (sample model)'
  },
  
  'barramundi-fish': {
    id: 'barramundi-fish',
    name: 'Barramundi Fish',
    modelPath: '/models/bits/BarramundiFish.glb',
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/barramundi-fish.png`,
    category: 'foundation',
    attachmentType: 'leg',
    description: 'Temporary leg bit (sample model)'
  },
  
  'water-bottle': {
    id: 'water-bottle',
    name: 'Water Bottle',
    modelPath: '/models/bits/WaterBottle.glb',
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/water-bottle.png`,
    category: 'foundation',
    attachmentType: 'arm',
    description: 'Temporary arm bit (sample model)'
  },
  
  // Additional sample models for testing
  'avocado': {
    id: 'avocado',
    name: 'Avocado',
    modelPath: '/models/bits/Avocado.glb',
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/avocado.png`,
    category: 'details',
    attachmentType: 'any',
    description: 'Sample detail bit'
  },
  
  'sunglasses': {
    id: 'sunglasses',
    name: 'Sunglasses',
    modelPath: '/models/bits/SunglassesKhronos.glb',
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/sunglasses.png`,
    category: 'details',
    attachmentType: 'head',
    description: 'Sample head accessory'
  },
  
  'rigged-figure': {
    id: 'rigged-figure',
    name: 'Rigged Figure',
    modelPath: '/models/bits/RiggedFigure.glb',
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/rigged-figure.png`,
    category: 'specialized',
    attachmentType: 'any',
    description: 'Sample rigged model'
  },
  
  'car-paint': {
    id: 'car-paint',
    name: 'Car Paint',
    modelPath: '/models/bits/ClearCoatCarPaint.glb',
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/car-paint.png`,
    category: 'plating',
    attachmentType: 'any',
    description: 'Sample material test'
  }
}

/**
 * Get all bits in the catalog (including custom bits)
 */
export function getAllBits(): BitDefinition[] {
  return [...Object.values(BitCatalog), ...customBitsCache]
}

/**
 * Get a specific bit by ID (checks both static catalog and custom bits)
 */
export function getBit(bitId: string): BitDefinition | undefined {
  // Check static catalog first
  const staticBit = BitCatalog[bitId]
  if (staticBit) return staticBit
  
  // Check custom bits cache
  return customBitsCache.find(bit => bit.id === bitId)
}

/**
 * Get bits by category
 */
export function getBitsByCategory(category: BitDefinition['category']): BitDefinition[] {
  return getAllBits().filter(bit => bit.category === category)
}

/**
 * Get bits by attachment type
 */
export function getBitsByAttachmentType(attachmentType: AttachmentType): BitDefinition[] {
  return getAllBits().filter(bit => 
    bit.attachmentType === attachmentType || bit.attachmentType === 'any'
  )
}

/**
 * Get foundation bits (primary structural bits)
 */
export function getFoundationBits(): BitDefinition[] {
  return getBitsByCategory('foundation')
}

/**
 * Load user-uploaded bits from Supabase
 * This function queries the bits table and returns custom user bits
 */
export async function loadUserBits(): Promise<BitDefinition[]> {
  try {
    // Get current user ID from Clerk
    // Note: This is a server-side function, so we use auth() from @clerk/nextjs/server
    // For client-side usage, we'll need to pass userId or use a different approach
    
    // For now, we'll query without user_id filtering and rely on RLS
    // Client components should fetch this via an API route
    const { data, error } = await supabase
      .from('bits')
      .select('*')
      .eq('is_approved', true)
      .order('upload_date', { ascending: false })
    
    if (error) {
      console.error('Error loading user bits:', error)
      return []
    }
    
    if (!data) {
      return []
    }
    
    // Transform database rows to BitDefinition format
    return data.map((row: any) => ({
      id: row.id,
      name: row.name,
      modelPath: row.model_path,
      category: row.category || 'details',
      attachmentType: 'any', // Default to 'any' - could be enhanced later
      description: row.description || '',
      thumbnailPath: row.thumbnail_path,
      tags: row.tags || [],
      preferredJointTypes: row.preferred_joint_types || [],
      isCustom: true,
      vertexCount: row.vertex_count,
      source: row.source || 'uploaded',
      generationJobId: row.generation_job_id,
    }))
  } catch (error) {
    console.error('Failed to load user bits:', error)
    return []
  }
}

/**
 * Load user bits for client-side use
 * Fetches via API route which uses Clerk auth + Supabase admin
 */
export async function loadUserBitsClient(): Promise<BitDefinition[]> {
  try {
    const response = await fetch('/api/user-bits')
    
    if (!response.ok) {
      console.error('Failed to fetch user bits:', response.statusText)
      return []
    }
    
    const { bits } = await response.json()
    
    // Update the cache so getBit() can find custom bits
    customBitsCache = bits || []
    
    return customBitsCache
    
  } catch (error) {
    console.error('Failed to load user bits:', error)
    return []
  }
}

/**
 * Load purchased marketplace bits for client-side use.
 * Calls /api/marketplace/purchases (auth required) and resolves model URLs
 * for each purchased listing so they can be placed in the editor like normal bits.
 */
export async function loadPurchasedBitsClient(): Promise<BitDefinition[]> {
  try {
    const res = await fetch('/api/marketplace/purchases')
    if (!res.ok) return []

    const { purchases } = await res.json()
    if (!Array.isArray(purchases) || purchases.length === 0) return []

    const bits: BitDefinition[] = []

    await Promise.allSettled(
      purchases.map(async (purchase: any) => {
        const listing = purchase.listing
        if (!listing) return

        // Fetch full listing to get modelUrls
        try {
          const detailRes = await fetch(`/api/marketplace/listings/${listing.id}`)
          if (!detailRes.ok) return
          const { listing: full } = await detailRes.json()
          const modelUrls: Record<string, string> = full?.modelUrls ?? full?.model_urls ?? {}
          const modelPath = modelUrls['generic'] ?? Object.values(modelUrls)[0] ?? ''
          if (!modelPath) return

          bits.push({
            id: `mkt-purchased-${listing.id}`,
            name: listing.title,
            modelPath,
            category: listing.tags?.[0] ?? 'details',
            attachmentType: 'any',
            description: `Purchased from marketplace`,
            thumbnailPath: listing.previewImages?.[0],
            isCustom: true,
            source: 'marketplace',
          })
        } catch {
          // skip this listing — non-fatal
        }
      })
    )

    // Register purchased bits in cache so getBit() can resolve them
    bits.forEach(b => {
      if (!customBitsCache.find(c => c.id === b.id)) {
        customBitsCache.push(b)
      }
    })

    return bits
  } catch (error) {
    console.error('Failed to load purchased bits:', error)
    return []
  }
}
