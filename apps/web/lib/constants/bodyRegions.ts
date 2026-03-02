import type { BitDefinition } from '@/lib/bitCatalog'

export type BodyRegion = 'All' | 'Head' | 'Torso' | 'Arms' | 'Hands' | 'Legs' | 'Feet'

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
  { id: 'feet',  label: 'Feet'  },
]

/** Maps a bit's attachmentType to the region pill it belongs under.
 *  Returns null for 'any' / unknown — those bits appear only under 'All'. */
export function attachmentToRegion(attachmentType: string): BodyRegion | null {
  switch (attachmentType) {
    case 'head': case 'neck':         return 'Head'
    case 'torso': case 'shoulder':    return 'Torso'
    case 'arm':                       return 'Arms'
    case 'hand':                      return 'Hands'
    case 'leg':                       return 'Legs'
    case 'foot':                      return 'Feet'
    default:                          return null
  }
}

export function matchesRegion(bit: BitDefinition, region: BodyRegion): boolean {
  if (region === 'All') return true
  return attachmentToRegion(bit.attachmentType) === region
}
