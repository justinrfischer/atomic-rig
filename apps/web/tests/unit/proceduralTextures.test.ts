/**
 * Unit Tests — Procedural Texture Engine
 *
 * Coverage:
 *   1. Noise pixel value ranges
 *   2. Seed affects cellular / voronoi output (was broken — ignored rand param)
 *   3. Pattern pixel values match expected geometry
 *   4. getTexture colorspace is set correctly per channel type
 *   5. Cache returns different entries for different colorspaces
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { ProceduralMap } from '@/lib/materialTypes'

// ─── THREE mock ──────────────────────────────────────────────────────────────
// vi.mock factories are hoisted before variable declarations, so we must use
// vi.hoisted to make the constructor available inside the factory.
// mockImplementation with a regular (non-arrow) function lets `new` work.
const mockCanvasTextureCtor = vi.hoisted(() =>
  vi.fn().mockImplementation(function (this: Record<string, unknown>) {
    this.colorSpace = ''
    this.wrapS = 0
    this.wrapT = 0
    this.needsUpdate = false
    this.dispose = vi.fn()
  }),
)

vi.mock('three', () => ({
  CanvasTexture: mockCanvasTextureCtor,
  RepeatWrapping: 1000,
  NoColorSpace: 'no-color-space',
  SRGBColorSpace: 'srgb',
}))

// ─── DOM mock (canvas) ───────────────────────────────────────────────────────
// getTexture -> generateCanvas -> document.createElement('canvas')
const makeFakeCanvas = (size = 64) => {
  const buffer = new Uint8ClampedArray(size * size * 4)
  const ctx = {
    createImageData: vi.fn((w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })),
    putImageData: vi.fn(),
  }
  return {
    width: size,
    height: size,
    getContext: vi.fn(() => ctx),
    toDataURL: vi.fn(() => 'data:image/png;base64,fake'),
    _ctx: ctx,
    _buffer: buffer,
  }
}

vi.stubGlobal('document', {
  createElement: vi.fn(() => makeFakeCanvas()),
})

// ─── Import SUT after mocks ───────────────────────────────────────────────────
import { _fillPixels, getTexture, clearTextureCache } from '@/lib/proceduralTextures'

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makePixels(size = 16): Uint8ClampedArray {
  return new Uint8ClampedArray(size * size * 4)
}

function pixel(data: Uint8ClampedArray, size: number, px: number, py: number) {
  const i = (py * size + px) * 4
  return { r: data[i], g: data[i + 1], b: data[i + 2], a: data[i + 3] }
}

function allAlpha255(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 255) return false
  }
  return true
}

function allInRange(data: Uint8ClampedArray, lo = 0, hi = 255): boolean {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] < lo || data[i] > hi) return false
    if (data[i + 1] < lo || data[i + 1] > hi) return false
    if (data[i + 2] < lo || data[i + 2] > hi) return false
  }
  return true
}

function arraysEqual(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

// ─── Noise tests ─────────────────────────────────────────────────────────────

describe('_fillPixels – noise variants', () => {
  const SIZE = 32
  const baseMap = (variant: ProceduralMap['variant']): ProceduralMap => ({
    type: 'noise',
    variant,
    params: { scale: 4, octaves: 4, seed: 0 },
    resolution: 512,
  })

  it.each(['perlin', 'fbm', 'cellular', 'voronoi'] as const)(
    '%s produces RGB values in [0, 255]',
    (variant) => {
      const data = makePixels(SIZE)
      _fillPixels(data, SIZE, baseMap(variant))
      expect(allInRange(data)).toBe(true)
    },
  )

  it.each(['perlin', 'fbm', 'cellular', 'voronoi'] as const)(
    '%s sets alpha channel to 255 on every pixel',
    (variant) => {
      const data = makePixels(SIZE)
      _fillPixels(data, SIZE, baseMap(variant))
      expect(allAlpha255(data)).toBe(true)
    },
  )

  it.each(['perlin', 'fbm', 'cellular', 'voronoi'] as const)(
    '%s produces variation (not all same value)',
    (variant) => {
      const data = makePixels(SIZE)
      _fillPixels(data, SIZE, baseMap(variant))
      const reds = new Set<number>()
      for (let i = 0; i < data.length; i += 4) reds.add(data[i])
      // Expect at least 2 distinct red values — flat textures would mean broken generator
      expect(reds.size).toBeGreaterThan(1)
    },
  )

  // ── BUG FIX: seed must affect cellular / voronoi ──────────────────────────
  it.each(['cellular', 'voronoi'] as const)(
    '%s produces different results for different seeds (seed was previously ignored)',
    (variant) => {
      const d0 = makePixels(SIZE)
      const d1 = makePixels(SIZE)
      _fillPixels(d0, SIZE, { ...baseMap(variant), params: { scale: 4, seed: 0 } })
      _fillPixels(d1, SIZE, { ...baseMap(variant), params: { scale: 4, seed: 42 } })
      expect(arraysEqual(d0, d1)).toBe(false)
    },
  )

  it('perlin produces same output for same seed', () => {
    const d0 = makePixels(SIZE)
    const d1 = makePixels(SIZE)
    _fillPixels(d0, SIZE, baseMap('perlin'))
    _fillPixels(d1, SIZE, baseMap('perlin'))
    expect(arraysEqual(d0, d1)).toBe(true)
  })

  it('respects color1 / color2 params', () => {
    const SIZE2 = 16
    const data = makePixels(SIZE2)
    _fillPixels(data, SIZE2, {
      type: 'noise',
      variant: 'perlin',
      params: {
        scale: 2,
        octaves: 1,
        seed: 0,
        // Force pure red at high values, pure green at low values
        color1: [1, 0, 0],
        color2: [0, 1, 0],
      },
      resolution: 256,
    })
    // Every pixel should be a mix of red and green — blue should be 0
    for (let i = 0; i < data.length; i += 4) {
      expect(data[i + 2]).toBe(0)  // blue always 0
    }
  })

  it('contrast=0 produces a flat grey texture', () => {
    const SIZE2 = 16
    const data = makePixels(SIZE2)
    _fillPixels(data, SIZE2, {
      type: 'noise',
      variant: 'perlin',
      params: { scale: 4, octaves: 4, seed: 0, contrast: 0, brightness: 0 },
      resolution: 256,
    })
    // With contrast=0 every val becomes (0-0.5)*0+0.5+0 = 0.5 → 127 or 128
    const reds = new Set<number>()
    for (let i = 0; i < data.length; i += 4) reds.add(data[i])
    expect(reds.size).toBe(1)
    expect([127, 128]).toContain([...reds][0])
  })
})

// ─── Pattern tests ────────────────────────────────────────────────────────────

describe('_fillPixels – pattern variants', () => {
  const SIZE = 256
  const basePattern = (variant: ProceduralMap['variant']): ProceduralMap => ({
    type: 'pattern',
    variant,
    params: {
      scale: 4,
      angle: 0,
      ratio: 0.5,
      color1: [1, 0, 0],  // red  = "on"
      color2: [0, 0, 1],  // blue = "off"
    },
    resolution: 512,
  })

  it.each(['checker', 'stripes', 'dots', 'brick', 'hex'] as const)(
    '%s sets alpha channel to 255 on every pixel',
    (variant) => {
      const data = makePixels(SIZE)
      _fillPixels(data, SIZE, basePattern(variant))
      expect(allAlpha255(data)).toBe(true)
    },
  )

  it.each(['checker', 'stripes', 'dots', 'brick', 'hex'] as const)(
    '%s produces variation (not a solid fill)',
    (variant) => {
      const data = makePixels(SIZE)
      _fillPixels(data, SIZE, basePattern(variant))
      // With red/blue palette, at least both colors should appear
      let hasRed = false, hasBlue = false
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === 255 && data[i + 2] === 0)  hasRed = true
        if (data[i] === 0   && data[i + 2] === 255) hasBlue = true
        if (hasRed && hasBlue) break
      }
      expect(hasRed).toBe(true)
      expect(hasBlue).toBe(true)
    },
  )

  it('checker top-left cell (0,0) is color1 (red)', () => {
    const data = makePixels(SIZE)
    _fillPixels(data, SIZE, basePattern('checker'))
    // With scale=4, each cell is SIZE/4 = 64px wide.  Pixel (32,32) is inside cell (0,0).
    const p = pixel(data, SIZE, 32, 32)
    expect(p.r).toBe(255)
    expect(p.b).toBe(0)
  })

  it('checker cell (1,0) is color2 (blue)', () => {
    const data = makePixels(SIZE)
    _fillPixels(data, SIZE, basePattern('checker'))
    // Cell (1,0): pixel at roughly (96, 32) → floor(96/256*4)=1, floor(32/256*4)=0 → (1+0)%2=1 → color2
    const p = pixel(data, SIZE, 96, 32)
    expect(p.r).toBe(0)
    expect(p.b).toBe(255)
  })

  it('stripes ratio=0.5 makes roughly half pixels color1', () => {
    const data = makePixels(SIZE)
    _fillPixels(data, SIZE, basePattern('stripes'))
    let redCount = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 255) redCount++
    }
    const fraction = redCount / (SIZE * SIZE)
    expect(fraction).toBeGreaterThan(0.45)
    expect(fraction).toBeLessThan(0.55)
  })

  it('dots center of tile is color1', () => {
    const data = makePixels(SIZE)
    // With scale=4, each tile is 64px.  Center of first tile is px=32,py=32.
    _fillPixels(data, SIZE, {
      ...basePattern('dots'),
      params: { ...basePattern('dots').params, ratio: 1.0 },  // max radius
    })
    // The centre of a tile (tu=0.5, tv=0.5) → du=0, dv=0 → inside dot → color1
    const p = pixel(data, SIZE, 32, 32)
    expect(p.r).toBe(255)
  })

  it('pattern color params are honoured — only color1/color2 appear', () => {
    const data = makePixels(SIZE)
    _fillPixels(data, SIZE, basePattern('checker'))
    for (let i = 0; i < data.length; i += 4) {
      const { r, g, b } = { r: data[i], g: data[i + 1], b: data[i + 2] }
      const isColor1 = r === 255 && g === 0   && b === 0
      const isColor2 = r === 0   && g === 0   && b === 255
      expect(isColor1 || isColor2).toBe(true)
    }
  })
})

// ─── getTexture colorspace tests ──────────────────────────────────────────────

describe('getTexture – colorspace', () => {
  beforeEach(() => {
    clearTextureCache()
    mockCanvasTextureCtor.mockClear()
  })

  afterEach(() => {
    clearTextureCache()
  })

  const sampleMap: ProceduralMap = {
    type: 'pattern',
    variant: 'checker',
    params: { scale: 2 },
    resolution: 256,
  }

  it('defaults to NoColorSpace (linear) when no colorspace arg supplied', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tex = getTexture(sampleMap) as any
    expect(tex.colorSpace).toBe('no-color-space')
  })

  it('sets SRGBColorSpace when explicitly requested (albedo / emission)', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tex = getTexture(sampleMap, 'srgb' as any) as any
    expect(tex.colorSpace).toBe('srgb')
  })

  it('returns the same cached instance when called twice with identical args', () => {
    const t1 = getTexture(sampleMap)
    const t2 = getTexture(sampleMap)
    expect(t1).toBe(t2)
    // Constructor was only called once
    expect(mockCanvasTextureCtor).toHaveBeenCalledTimes(1)
  })

  it('creates a separate cache entry for each colorspace', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const t1 = getTexture(sampleMap)                 // NoColorSpace (default)
    const t2 = getTexture(sampleMap, 'srgb' as any)  // SRGBColorSpace
    expect(t1).not.toBe(t2)
    expect(mockCanvasTextureCtor).toHaveBeenCalledTimes(2)
  })
})
