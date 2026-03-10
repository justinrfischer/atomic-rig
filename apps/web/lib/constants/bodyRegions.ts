import type { BitDefinition } from '@/lib/bitCatalog'

export type BodyRegion = 'All' | 'Head' | 'Torso' | 'Arms' | 'Hands' | 'Legs' | 'Feet' | 'Primitives'

/**
 * Single source of truth for body-region pills.
 * `id`    — lowercase tag value sent to the browse API as `tags=`
 * `label` — display text and the BodyRegion state value used in the editor
 */
export const BODY_REGIONS: ReadonlyArray<{ id: string; label: BodyRegion }> = [
  { id: '',      label: 'All'   },
  { id: 'head',  label: 'Head'  },
  { id: 'torso', label: 'Torso' },
  { id: 'arms',  label: 'Arms'  },
  { id: 'hands', label: 'Hands' },
  { id: 'legs',  label: 'Legs'  },
  { id: 'feet',       label: 'Feet'       },
  { id: 'primitives', label: 'Primitives' },
]

/** Maps a bit's attachmentType to the region pill it belongs under.
 *  Returns null for 'any' / unknown — those bits appear only under 'All'. */
export function attachmentToRegion(attachmentType: string): BodyRegion | null {
  switch (attachmentType) {
    case 'head': case 'neck':     return 'Head'
    case 'torso': case 'shoulder': return 'Torso'
    case 'arm':                   return 'Arms'
    case 'hand':                  return 'Hands'
    case 'leg':                   return 'Legs'
    case 'foot':                  return 'Feet'
    default:                      return null
  }
}

/**
 * Maps a bit's DB category field to a BodyRegion.
 * Handles both id-form ('primitives') and label-form ('Primitives') stored by
 * different upload paths. Uses BODY_REGIONS as the single source of truth.
 */
function categoryFieldToRegion(category: string): BodyRegion | null {
  const lower = category.toLowerCase()
  const match = BODY_REGIONS.find(r => r.id !== '' && (r.id === lower || r.label.toLowerCase() === lower))
  return match ? match.label : null
}

export function matchesRegion(bit: BitDefinition, region: BodyRegion): boolean {
  if (region === 'All') return true
  // For catalog bits: derive region from attachmentType (e.g. 'arm' → 'Arms')
  if (attachmentToRegion(bit.attachmentType) === region) return true
  // For DB-sourced bits: category column stores the region id or label
  // ('primitives', 'Primitives', 'head', 'Head', etc.)
  return categoryFieldToRegion(bit.category) === region
}
