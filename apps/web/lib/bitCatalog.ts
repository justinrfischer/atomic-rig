/**
 * Bit Catalog - Temporary catalog of available bits
 * 
 * Using sample glTF models as placeholder bits for testing.
 * These will be replaced with actual mechanical/industrial bits later.
 */

// import { JointType } from './skeleton' // Removed: not exported or used
import { supabase } from './supabase'
import { AttachmentType } from '@/lib/skeletonMapping'
import type { MaterialChannels } from './materialTypes'
import { assetUrl } from './assetUrl'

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
  /** Default PBR material applied when this bit is first placed in the editor. */
  defaultMaterial?: MaterialChannels
  // Future: dimensions, etc.
}

// Cache for custom bits loaded from Supabase
let customBitsCache: BitDefinition[] = []

/**
 * Default material for Primitives-category bits: shiny metallic blue matching
 * the app's electric-blue brand colour (#3b82f6 → [0.231, 0.510, 0.965]).
 */
export const PRIMITIVES_METALLIC_BLUE: MaterialChannels = {
  albedo:    { color: [0.231, 0.510, 0.965] },
  roughness: { value: 0.15 },
  metalness: { value: 0.95 },
  normal:    { scale: 1.0 },
  ao:        { intensity: 1.0 },
  emission:  { color: [1, 1, 1], intensity: 0 },
  clearcoat: { value: 0.8, roughness: 0.05 },
  presetId:  null,
}

/** Returns the default material for a given category, or undefined if none defined. */
export function getCategoryDefaultMaterial(category: string): MaterialChannels | undefined {
  switch (category.toLowerCase()) {
    case 'primitives': return PRIMITIVES_METALLIC_BLUE
    default:           return undefined
  }
}

/**
 * Temporary bit catalog using sample glTF models
 */
export const BitCatalog: Record<string, BitDefinition> = {
  'damaged-helmet': {
    id: 'damaged-helmet',
    name: 'Damaged Helmet',
    modelPath: assetUrl('/models/bits/DamagedHelmet.glb'),
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/damaged-helmet.png`,
    category: 'foundation',
    attachmentType: 'head',
    description: 'Temporary head bit (sample model)'
  },
  
  'materials-shoe': {
    id: 'materials-shoe',
    name: 'Materials Shoe',
    modelPath: assetUrl('/models/bits/MaterialsVariantsShoe.glb'),
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/materials-shoe.png`,
    category: 'foundation',
    attachmentType: 'foot',
    description: 'Temporary foot bit (sample model)'
  },
  
  'boombox': {
    id: 'boombox',
    name: 'BoomBox',
    modelPath: assetUrl('/models/bits/BoomBox.glb'),
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/boombox.png`,
    category: 'foundation',
    attachmentType: 'torso',
    description: 'Temporary torso bit (sample model)'
  },
  
  'barramundi-fish': {
    id: 'barramundi-fish',
    name: 'Barramundi Fish',
    modelPath: assetUrl('/models/bits/BarramundiFish.glb'),
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/barramundi-fish.png`,
    category: 'foundation',
    attachmentType: 'leg',
    description: 'Temporary leg bit (sample model)'
  },
  
  'water-bottle': {
    id: 'water-bottle',
    name: 'Water Bottle',
    modelPath: assetUrl('/models/bits/WaterBottle.glb'),
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/water-bottle.png`,
    category: 'foundation',
    attachmentType: 'arm',
    description: 'Temporary arm bit (sample model)'
  },
  
  // Additional sample models for testing
  'avocado': {
    id: 'avocado',
    name: 'Avocado',
    modelPath: assetUrl('/models/bits/Avocado.glb'),
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/avocado.png`,
    category: 'details',
    attachmentType: 'any',
    description: 'Sample detail bit'
  },
  
  'sunglasses': {
    id: 'sunglasses',
    name: 'Sunglasses',
    modelPath: assetUrl('/models/bits/SunglassesKhronos.glb'),
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/sunglasses.png`,
    category: 'details',
    attachmentType: 'head',
    description: 'Sample head accessory'
  },
  
  'rigged-figure': {
    id: 'rigged-figure',
    name: 'Rigged Figure',
    modelPath: assetUrl('/models/bits/RiggedFigure.glb'),
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/rigged-figure.png`,
    category: 'specialized',
    attachmentType: 'any',
    description: 'Sample rigged model'
  },
  
  'car-paint': {
    id: 'car-paint',
    name: 'Car Paint',
    modelPath: assetUrl('/models/bits/ClearCoatCarPaint.glb'),
    thumbnailPath: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/thumbnails/catalog/car-paint.png`,
    category: 'plating',
    attachmentType: 'any',
    description: 'Sample material test'
  },

  // ── Primitives ────────────────────────────────────────────────────────────
  'primitive-box': {
    id: 'primitive-box',
    name: 'Box',
    modelPath: assetUrl('/models/primitives/box.glb'),
    category: 'primitives',
    attachmentType: 'any',
    description: 'Unit cube (1×1×1)',
    tags: ['primitive', 'box', 'cube'],
    defaultMaterial: PRIMITIVES_METALLIC_BLUE,
  },
  'primitive-sphere': {
    id: 'primitive-sphere',
    name: 'Sphere',
    modelPath: assetUrl('/models/primitives/sphere.glb'),
    category: 'primitives',
    attachmentType: 'any',
    description: 'Unit sphere (radius 0.5)',
    tags: ['primitive', 'sphere'],
    defaultMaterial: PRIMITIVES_METALLIC_BLUE,
  },
  'primitive-cylinder': {
    id: 'primitive-cylinder',
    name: 'Cylinder',
    modelPath: assetUrl('/models/primitives/cylinder.glb'),
    category: 'primitives',
    attachmentType: 'any',
    description: 'Unit cylinder (radius 0.5, height 1)',
    tags: ['primitive', 'cylinder'],
    defaultMaterial: PRIMITIVES_METALLIC_BLUE,
  },
  'primitive-capsule': {
    id: 'primitive-capsule',
    name: 'Capsule',
    modelPath: assetUrl('/models/primitives/capsule.glb'),
    category: 'primitives',
    attachmentType: 'any',
    description: 'Capsule (radius 0.3, height 1)',
    tags: ['primitive', 'capsule'],
    defaultMaterial: PRIMITIVES_METALLIC_BLUE,
  },
  'primitive-cone': {
    id: 'primitive-cone',
    name: 'Cone',
    modelPath: assetUrl('/models/primitives/cone.glb'),
    category: 'primitives',
    attachmentType: 'any',
    description: 'Unit cone (radius 0.5, height 1)',
    tags: ['primitive', 'cone'],
    defaultMaterial: PRIMITIVES_METALLIC_BLUE,
  },
  'primitive-torus': {
    id: 'primitive-torus',
    name: 'Torus',
    modelPath: assetUrl('/models/primitives/torus.glb'),
    category: 'primitives',
    attachmentType: 'any',
    description: 'Torus ring (radius 0.4, tube 0.15)',
    tags: ['primitive', 'torus', 'ring'],
    defaultMaterial: PRIMITIVES_METALLIC_BLUE,
  },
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
    return data.map((row: any) => {
      const category: string = row.category || 'details'
      return {
        id: row.id,
        name: row.name,
        modelPath: row.model_path,
        category,
        attachmentType: 'any', // Default to 'any' - could be enhanced later
        description: row.description || '',
        thumbnailPath: row.thumbnail_path,
        tags: row.tags || [],
        preferredJointTypes: row.preferred_joint_types || [],
        isCustom: true,
        vertexCount: row.vertex_count,
        source: row.source || 'uploaded',
        generationJobId: row.generation_job_id,
        defaultMaterial: getCategoryDefaultMaterial(category),
      }
    })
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
      if (response.status !== 401) {
        console.error('Failed to fetch user bits:', response.statusText)
      }
      return []
    }
    
    const { bits } = await response.json()

    // Inject category-driven default materials
    const userBits: BitDefinition[] = (bits || []).map((bit: BitDefinition) => ({
      ...bit,
      defaultMaterial: bit.defaultMaterial ?? getCategoryDefaultMaterial(bit.category),
    }))

    // Merge: replace/add user-owned entries without wiping starter or purchased
    // bits that loadStarterBitsClient / loadPurchasedBitsClient already registered.
    const userIds = new Set(userBits.map(b => b.id))
    customBitsCache = [
      ...customBitsCache.filter(b => !userIds.has(b.id)),
      ...userBits,
    ]

    return userBits
    
  } catch (error) {
    console.error('Failed to load user bits:', error)
    return []
  }
}

/**
 * Load admin-selected starter bits for client-side use.
 * Fetches via /api/bits/catalog (public, no auth) and registers the bits in
 * customBitsCache so getBit() can resolve their model paths for placement.
 */
export async function loadStarterBitsClient(): Promise<BitDefinition[]> {
  try {
    const res = await fetch('/api/bits/catalog')
    if (!res.ok) return []
    const { bits } = await res.json()
    if (!Array.isArray(bits)) return []

    const defs: BitDefinition[] = bits.map((b: any) => {
      const category: string = b.category || 'details'
      return {
        id: b.id,
        name: b.name,
        modelPath: b.model_path ?? '',
        category,
        attachmentType: 'any' as AttachmentType,
        description: b.description || '',
        thumbnailPath: b.thumbnail_path ?? undefined,
        tags: b.tags ?? [],
        isCustom: false,
        source: 'uploaded' as const,
        defaultMaterial: getCategoryDefaultMaterial(category),
      }
    })

    // Register in cache so getBit() can resolve them for placement
    defs.forEach(b => {
      if (!customBitsCache.find(c => c.id === b.id)) customBitsCache.push(b)
    })

    return defs
  } catch {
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
