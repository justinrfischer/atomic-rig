/**
 * Bit Catalog - Temporary catalog of available bits
 * 
 * Using sample glTF models as placeholder bits for testing.
 * These will be replaced with actual mechanical/industrial bits later.
 */

import { JointType } from './skeleton'
import { supabase } from './supabase'

export interface BitDefinition {
  id: string
  name: string
  modelPath: string
  category: 'foundation' | 'joints' | 'plating' | 'specialized' | 'details' | string
  attachmentType: JointType | 'any'
  description: string
  thumbnailPath?: string
  tags?: string[]
  preferredJointTypes?: string[]
  isCustom?: boolean
  // Future: dimensions, etc.
}

/**
 * Temporary bit catalog using sample glTF models
 */
export const BitCatalog: Record<string, BitDefinition> = {
  'damaged-helmet': {
    id: 'damaged-helmet',
    name: 'Damaged Helmet',
    modelPath: '/models/bits/DamagedHelmet.glb',
    category: 'foundation',
    attachmentType: 'head',
    description: 'Temporary head bit (sample model)'
  },
  
  'materials-shoe': {
    id: 'materials-shoe',
    name: 'Materials Shoe',
    modelPath: '/models/bits/MaterialsVariantsShoe.glb',
    category: 'foundation',
    attachmentType: 'foot',
    description: 'Temporary foot bit (sample model)'
  },
  
  'boombox': {
    id: 'boombox',
    name: 'BoomBox',
    modelPath: '/models/bits/BoomBox.glb',
    category: 'foundation',
    attachmentType: 'spine',
    description: 'Temporary torso bit (sample model)'
  },
  
  'barramundi-fish': {
    id: 'barramundi-fish',
    name: 'Barramundi Fish',
    modelPath: '/models/bits/BarramundiFish.glb',
    category: 'foundation',
    attachmentType: 'knee',
    description: 'Temporary leg bit (sample model)'
  },
  
  'water-bottle': {
    id: 'water-bottle',
    name: 'Water Bottle',
    modelPath: '/models/bits/WaterBottle.glb',
    category: 'foundation',
    attachmentType: 'elbow',
    description: 'Temporary arm bit (sample model)'
  },
  
  // Additional sample models for testing
  'avocado': {
    id: 'avocado',
    name: 'Avocado',
    modelPath: '/models/bits/Avocado.glb',
    category: 'details',
    attachmentType: 'any',
    description: 'Sample detail bit'
  },
  
  'sunglasses': {
    id: 'sunglasses',
    name: 'Sunglasses',
    modelPath: '/models/bits/SunglassesKhronos.glb',
    category: 'details',
    attachmentType: 'head',
    description: 'Sample head accessory'
  },
  
  'rigged-figure': {
    id: 'rigged-figure',
    name: 'Rigged Figure',
    modelPath: '/models/bits/RiggedFigure.glb',
    category: 'specialized',
    attachmentType: 'any',
    description: 'Sample rigged model'
  },
  
  'car-paint': {
    id: 'car-paint',
    name: 'Car Paint',
    modelPath: '/models/bits/ClearCoatCarPaint.glb',
    category: 'plating',
    attachmentType: 'any',
    description: 'Sample material test'
  }
}

/**
 * Get all bits in the catalog
 */
export function getAllBits(): BitDefinition[] {
  return Object.values(BitCatalog)
}

/**
 * Get a specific bit by ID
 */
export function getBit(bitId: string): BitDefinition | undefined {
  return BitCatalog[bitId]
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
export function getBitsByAttachmentType(attachmentType: JointType | 'any'): BitDefinition[] {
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
    return data.map(row => ({
      id: row.id,
      name: row.name,
      modelPath: row.model_path,
      category: row.category || 'details',
      attachmentType: 'any', // Default to 'any' - could be enhanced later
      description: row.description || '',
      thumbnailPath: row.thumbnail_path,
      tags: row.tags || [],
      preferredJointTypes: row.preferred_joint_types || [],
      isCustom: true
    }))
  } catch (error) {
    console.error('Failed to load user bits:', error)
    return []
  }
}

/**
 * Load user bits for client-side use
 * This is a lightweight version that can be called from client components
 */
export async function loadUserBitsClient(): Promise<BitDefinition[]> {
  try {
    // Fetch user bits via API route (to be created if needed)
    // For now, directly query with Supabase client (RLS will handle permissions)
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
    
    return data.map(row => ({
      id: row.id,
      name: row.name,
      modelPath: row.model_path,
      category: row.category || 'details',
      attachmentType: 'any',
      description: row.description || '',
      thumbnailPath: row.thumbnail_path,
      tags: row.tags || [],
      preferredJointTypes: row.preferred_joint_types || [],
      isCustom: true
    }))
  } catch (error) {
    console.error('Failed to load user bits:', error)
    return []
  }
}
