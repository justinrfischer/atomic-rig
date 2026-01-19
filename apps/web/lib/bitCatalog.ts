/**
 * Bit Catalog - Temporary catalog of available bits
 * 
 * Using sample glTF models as placeholder bits for testing.
 * These will be replaced with actual mechanical/industrial bits later.
 */

import { JointType } from './skeleton'

export interface BitDefinition {
  id: string
  name: string
  modelPath: string
  category: 'foundation' | 'joints' | 'plating' | 'specialized' | 'details'
  attachmentType: JointType | 'any'
  description: string
  // Future: thumbnail, tags, dimensions, etc.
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
