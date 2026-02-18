/**
 * Material System - PBR material presets for bits
 * 
 * Provides physically-based rendering (PBR) materials with
 * metalness/roughness workflow for mechanical/industrial aesthetics.
 */

import { MeshStandardMaterialParameters, Color } from 'three'
import type { MaterialChannels, RGBColor } from './materialTypes'
import { defaultChannels } from './materialTypes'

export interface MaterialPreset {
  id: string
  name: string
  category: 'metal' | 'painted' | 'weathered' | 'special'
  properties: MeshStandardMaterialParameters
  description?: string
}

/**
 * PBR Material Presets
 * Using MeshStandardMaterial properties (color, metalness, roughness, emissive)
 */
export const MaterialPresets: Record<string, MaterialPreset> = {
  // ===== DEFAULT =====
  'default': {
    id: 'default',
    name: 'Default (Original)',
    category: 'metal',
    properties: {},
    description: 'Use original model material'
  },
  
  // ===== METALS =====
  'steel': {
    id: 'steel',
    name: 'Steel',
    category: 'metal',
    properties: {
      color: 0xcccccc,
      metalness: 0.9,
      roughness: 0.3
    },
    description: 'Clean polished steel'
  },
  
  'brushed-aluminum': {
    id: 'brushed-aluminum',
    name: 'Brushed Aluminum',
    category: 'metal',
    properties: {
      color: 0xd4d4d4,
      metalness: 0.95,
      roughness: 0.5
    },
    description: 'Brushed aluminum finish'
  },
  
  'brass': {
    id: 'brass',
    name: 'Brass',
    category: 'metal',
    properties: {
      color: 0xb5a642,
      metalness: 0.85,
      roughness: 0.4
    },
    description: 'Brass metal'
  },
  
  'copper': {
    id: 'copper',
    name: 'Copper',
    category: 'metal',
    properties: {
      color: 0xb87333,
      metalness: 0.9,
      roughness: 0.3
    },
    description: 'Copper metal'
  },
  
  'chrome': {
    id: 'chrome',
    name: 'Chrome',
    category: 'metal',
    properties: {
      color: 0xffffff,
      metalness: 1.0,
      roughness: 0.1
    },
    description: 'Highly reflective chrome'
  },
  
  'titanium': {
    id: 'titanium',
    name: 'Titanium',
    category: 'metal',
    properties: {
      color: 0xc0c0c0,
      metalness: 0.95,
      roughness: 0.35
    },
    description: 'Titanium alloy'
  },
  
  // ===== PAINTED =====
  'matte-black': {
    id: 'matte-black',
    name: 'Matte Black',
    category: 'painted',
    properties: {
      color: 0x1a1a1a,
      metalness: 0.1,
      roughness: 0.9
    },
    description: 'Flat black paint'
  },
  
  'glossy-black': {
    id: 'glossy-black',
    name: 'Glossy Black',
    category: 'painted',
    properties: {
      color: 0x000000,
      metalness: 0.2,
      roughness: 0.2
    },
    description: 'Shiny black paint'
  },
  
  'glossy-red': {
    id: 'glossy-red',
    name: 'Glossy Red',
    category: 'painted',
    properties: {
      color: 0xcc0000,
      metalness: 0.2,
      roughness: 0.2
    },
    description: 'Shiny red paint'
  },
  
  'military-green': {
    id: 'military-green',
    name: 'Military Green',
    category: 'painted',
    properties: {
      color: 0x4a5f3a,
      metalness: 0.1,
      roughness: 0.8
    },
    description: 'Military olive drab'
  },
  
  'safety-yellow': {
    id: 'safety-yellow',
    name: 'Safety Yellow',
    category: 'painted',
    properties: {
      color: 0xffd700,
      metalness: 0.1,
      roughness: 0.6
    },
    description: 'High visibility yellow'
  },
  
  'industrial-orange': {
    id: 'industrial-orange',
    name: 'Industrial Orange',
    category: 'painted',
    properties: {
      color: 0xff6600,
      metalness: 0.1,
      roughness: 0.7
    },
    description: 'Industrial orange'
  },
  
  // ===== WEATHERED =====
  'rusted-metal': {
    id: 'rusted-metal',
    name: 'Rusted Metal',
    category: 'weathered',
    properties: {
      color: 0x8b4513,
      metalness: 0.4,
      roughness: 0.9
    },
    description: 'Oxidized rusty metal'
  },
  
  'worn-paint': {
    id: 'worn-paint',
    name: 'Worn Paint',
    category: 'weathered',
    properties: {
      color: 0x666666,
      metalness: 0.3,
      roughness: 0.85
    },
    description: 'Chipped and faded paint'
  },
  
  'dirty-steel': {
    id: 'dirty-steel',
    name: 'Dirty Steel',
    category: 'weathered',
    properties: {
      color: 0x888888,
      metalness: 0.6,
      roughness: 0.7
    },
    description: 'Grimy weathered steel'
  },
  
  'corroded-brass': {
    id: 'corroded-brass',
    name: 'Corroded Brass',
    category: 'weathered',
    properties: {
      color: 0x8b7355,
      metalness: 0.5,
      roughness: 0.8
    },
    description: 'Tarnished brass'
  },
  
  // ===== SPECIAL =====
  'carbon-fiber': {
    id: 'carbon-fiber',
    name: 'Carbon Fiber',
    category: 'special',
    properties: {
      color: 0x1a1a1a,
      metalness: 0.3,
      roughness: 0.4
    },
    description: 'Carbon fiber composite'
  },
  
  'plastic-black': {
    id: 'plastic-black',
    name: 'Black Plastic',
    category: 'special',
    properties: {
      color: 0x2a2a2a,
      metalness: 0.0,
      roughness: 0.5
    },
    description: 'Matte black plastic'
  },
  
  'rubber': {
    id: 'rubber',
    name: 'Rubber',
    category: 'special',
    properties: {
      color: 0x1a1a1a,
      metalness: 0.0,
      roughness: 0.95
    },
    description: 'Rubber material'
  },
  
  'gold': {
    id: 'gold',
    name: 'Gold',
    category: 'special',
    properties: {
      color: 0xffd700,
      metalness: 1.0,
      roughness: 0.2
    },
    description: 'Polished gold'
  },
  
  'neon-blue': {
    id: 'neon-blue',
    name: 'Neon Blue',
    category: 'special',
    properties: {
      color: 0x00ffff,
      metalness: 0.0,
      roughness: 0.3,
      emissive: 0x0088ff,
      emissiveIntensity: 0.5
    },
    description: 'Glowing neon blue'
  },
  
  'neon-green': {
    id: 'neon-green',
    name: 'Neon Green',
    category: 'special',
    properties: {
      color: 0x00ff00,
      metalness: 0.0,
      roughness: 0.3,
      emissive: 0x00ff00,
      emissiveIntensity: 0.5
    },
    description: 'Glowing neon green'
  }
}

/**
 * Get all material presets
 */
export function getAllMaterials(): MaterialPreset[] {
  return Object.values(MaterialPresets)
}

/**
 * Get material by ID
 */
export function getMaterial(materialId: string): MaterialPreset | undefined {
  return MaterialPresets[materialId]
}

/**
 * Get materials by category
 */
export function getMaterialsByCategory(category: MaterialPreset['category']): MaterialPreset[] {
  return getAllMaterials().filter(mat => mat.category === category)
}

/**
 * Get default material (steel)
 */
export function getDefaultMaterial(): MaterialPreset {
  return MaterialPresets['steel']
}

/**
 * Convert a hex colour number from MeshStandardMaterialParameters to RGBColor [0‑1]
 */
function hexToRGB(hex: number | undefined): RGBColor {
  if (hex === undefined) return [1, 1, 1]
  const c = new Color(hex)
  return [c.r, c.g, c.b]
}

/**
 * Convert a MaterialPreset to the new MaterialChannels shape.
 * Used by the material editor preset picker.
 */
export function presetToChannels(presetId: string): MaterialChannels {
  const preset = getMaterial(presetId)
  if (!preset || preset.id === 'default') return defaultChannels('default')

  const props = preset.properties
  const emissiveHex = props.emissive as number | undefined
  const emissiveColor: RGBColor = emissiveHex !== undefined ? hexToRGB(emissiveHex) : [1, 1, 1]
  const emissiveIntensity = typeof props.emissiveIntensity === 'number' ? props.emissiveIntensity : 0

  return {
    albedo:    { color: hexToRGB(props.color as number | undefined) },
    roughness: { value: props.roughness ?? 0.5 },
    metalness: { value: props.metalness ?? 0.0 },
    normal:    { scale: 1.0 },
    ao:        { intensity: 1.0 },
    emission:  { color: emissiveColor, intensity: emissiveIntensity },
    presetId,
  }
}
