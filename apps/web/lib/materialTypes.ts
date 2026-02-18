/**
 * Material Types - Full PBR material channel definitions
 *
 * Supports core PBR (albedo, roughness, metalness, normal, AO, emission)
 * plus advanced effects (clearcoat, transmission, sheen, iridescence)
 * via THREE.MeshPhysicalMaterial.
 *
 * Each channel can have a flat value and an optional procedural texture map.
 * ProceduralMap descriptors are pure JSON — textures are regenerated on load.
 */

// ─── Primitives ──────────────────────────────────────────────────────────────

export type RGBColor = [number, number, number]

// ─── Procedural Maps ─────────────────────────────────────────────────────────

export type NoiseVariant = 'perlin' | 'cellular' | 'voronoi' | 'fbm'
export type PatternVariant = 'checker' | 'brick' | 'hex' | 'stripes' | 'dots'
export type MapVariant = NoiseVariant | PatternVariant

export interface ProceduralMapParams {
  scale?: number         // 1–32, default 4 (UV tiling frequency)
  octaves?: number       // noise only, 1–8, default 4 (fractal layers)
  contrast?: number      // 0–2, default 1
  brightness?: number    // -1–1, default 0
  angle?: number         // pattern rotation degrees 0–360, default 0
  color1?: RGBColor      // primary colour (patterns), default [1,1,1]
  color2?: RGBColor      // secondary colour (patterns), default [0,0,0]
  ratio?: number         // checker/brick proportion 0–1, default 0.5
  seed?: number          // PRNG seed for reproducibility, default 0
}

export interface ProceduralMap {
  type: 'noise' | 'pattern'
  variant: MapVariant
  params: ProceduralMapParams
  resolution?: 256 | 512 | 1024  // canvas size, default 512
}

// ─── Channel Types ────────────────────────────────────────────────────────────

export interface ScalarChannel {
  value: number
  map?: ProceduralMap
}

export interface ColorChannel {
  color: RGBColor
  map?: ProceduralMap
}

// ─── Full Material Channels ───────────────────────────────────────────────────

export interface MaterialChannels {
  // Core PBR — always present
  albedo:    ColorChannel
  roughness: ScalarChannel   // 0–1
  metalness: ScalarChannel   // 0–1
  normal:    { scale: number; map?: ProceduralMap }
  ao:        { intensity: number; map?: ProceduralMap }
  emission:  { color: RGBColor; intensity: number; map?: ProceduralMap }

  // Advanced — optional; only applied when present
  clearcoat?: {
    value: number        // 0–1
    roughness: number    // 0–1
  }
  transmission?: {
    value: number        // 0–1
    ior: number          // 1.0–2.5, default 1.5
    thickness: number    // world units, 0–5
  }
  sheen?: {
    color: RGBColor
    roughness: number    // 0–1
  }
  iridescence?: {
    value: number        // 0–1
    ior: number          // 1.0–2.5, default 1.3
  }

  // Preset linkage — null means fully custom
  presetId: string | null
}

// ─── Saved Materials ──────────────────────────────────────────────────────────

export interface SavedMaterial {
  id: string
  name: string
  channels: MaterialChannels
  createdAt: string   // ISO 8601
}

// ─── Legacy Material (for migration) ─────────────────────────────────────────

export interface LegacyMaterial {
  materialId: string
  colorTint: [number, number, number]
  roughnessOverride: number | null
  emissiveIntensity: number
}

export function isLegacyMaterial(m: unknown): m is LegacyMaterial {
  return (
    typeof m === 'object' &&
    m !== null &&
    'materialId' in m &&
    'colorTint' in m
  )
}

// ─── Defaults ─────────────────────────────────────────────────────────────────

export function defaultChannels(presetId: string | null = null): MaterialChannels {
  return {
    albedo:    { color: [1, 1, 1] },
    roughness: { value: 0.5 },
    metalness: { value: 0.0 },
    normal:    { scale: 1.0 },
    ao:        { intensity: 1.0 },
    emission:  { color: [1, 1, 1], intensity: 0 },
    presetId,
  }
}

// ─── Param Schemas for UI ─────────────────────────────────────────────────────

export interface ParamDef {
  key: keyof ProceduralMapParams
  label: string
  min: number
  max: number
  step: number
  default: number | RGBColor
  type: 'number' | 'color'
}

const NOISE_COMMON: ParamDef[] = [
  { key: 'scale',      label: 'Scale',      min: 1,   max: 32,  step: 0.5,  default: 4,          type: 'number' },
  { key: 'octaves',    label: 'Octaves',    min: 1,   max: 8,   step: 1,    default: 4,          type: 'number' },
  { key: 'contrast',   label: 'Contrast',   min: 0,   max: 2,   step: 0.05, default: 1,          type: 'number' },
  { key: 'brightness', label: 'Brightness', min: -1,  max: 1,   step: 0.05, default: 0,          type: 'number' },
  { key: 'color1',     label: 'Color 1',    min: 0,   max: 1,   step: 0.01, default: [1, 1, 1] as RGBColor, type: 'color' },
  { key: 'color2',     label: 'Color 2',    min: 0,   max: 1,   step: 0.01, default: [0, 0, 0] as RGBColor, type: 'color' },
  { key: 'seed',       label: 'Seed',       min: 0,   max: 999, step: 1,    default: 0,          type: 'number' },
]

const PATTERN_COMMON: ParamDef[] = [
  { key: 'scale',      label: 'Scale',      min: 1,   max: 32,  step: 0.5,  default: 4,          type: 'number' },
  { key: 'angle',      label: 'Angle',      min: 0,   max: 360, step: 1,    default: 0,          type: 'number' },
  { key: 'color1',     label: 'Color 1',    min: 0,   max: 1,   step: 0.01, default: [1, 1, 1] as RGBColor, type: 'color' },
  { key: 'color2',     label: 'Color 2',    min: 0,   max: 1,   step: 0.01, default: [0, 0, 0] as RGBColor, type: 'color' },
  { key: 'ratio',      label: 'Ratio',      min: 0.1, max: 0.9, step: 0.05, default: 0.5,        type: 'number' },
]

export const GENERATOR_PARAMS: Record<MapVariant, ParamDef[]> = {
  perlin:   NOISE_COMMON,
  fbm:      NOISE_COMMON,
  cellular: NOISE_COMMON.filter(p => p.key !== 'octaves'),
  voronoi:  NOISE_COMMON.filter(p => p.key !== 'octaves'),
  checker:  PATTERN_COMMON,
  brick:    PATTERN_COMMON,
  hex:      PATTERN_COMMON.filter(p => p.key !== 'ratio'),
  stripes:  PATTERN_COMMON,
  dots:     PATTERN_COMMON,
}

export const NOISE_VARIANTS: NoiseVariant[] = ['perlin', 'fbm', 'cellular', 'voronoi']
export const PATTERN_VARIANTS: PatternVariant[] = ['checker', 'brick', 'hex', 'stripes', 'dots']

export const VARIANT_LABELS: Record<MapVariant, string> = {
  perlin:   'Perlin Noise',
  fbm:      'fBm (Fractal)',
  cellular: 'Cellular',
  voronoi:  'Voronoi',
  checker:  'Checker',
  brick:    'Brick',
  hex:      'Hexagonal',
  stripes:  'Stripes',
  dots:     'Dots',
}
