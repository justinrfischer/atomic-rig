import { describe, it, expect } from 'vitest'
import { deriveStudioColors, STUDIO_PRESETS } from '@/lib/studioPresets'

function getLightness(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  return ((max + min) / 2) * 100
}

describe('deriveStudioColors', () => {
  it('wallColor equals the input baseColor', () => {
    expect(deriveStudioColors('#808080').wallColor).toBe('#808080')
  })

  it('floorColor is darker than wallColor', () => {
    const { floorColor, wallColor } = deriveStudioColors('#808080')
    expect(getLightness(floorColor)).toBeLessThan(getLightness(wallColor))
  })

  it('backgroundColor is lighter than wallColor', () => {
    const { backgroundColor, wallColor } = deriveStudioColors('#808080')
    expect(getLightness(backgroundColor)).toBeGreaterThan(getLightness(wallColor))
  })

  it('preserves hue for a tinted input (blue channel dominant)', () => {
    const { floorColor, backgroundColor } = deriveStudioColors('#4466aa')
    expect(parseInt(floorColor.slice(5, 7), 16)).toBeGreaterThan(parseInt(floorColor.slice(1, 3), 16))
    expect(parseInt(backgroundColor.slice(5, 7), 16)).toBeGreaterThan(parseInt(backgroundColor.slice(1, 3), 16))
  })

  it('clamps floor lightness — never below 0', () => {
    expect(getLightness(deriveStudioColors('#000000').floorColor)).toBeGreaterThanOrEqual(0)
  })

  it('clamps background lightness — never above 100', () => {
    expect(getLightness(deriveStudioColors('#ffffff').backgroundColor)).toBeLessThanOrEqual(100)
  })

  it('STUDIO_PRESETS.white produces a light background', () => {
    expect(getLightness(deriveStudioColors(STUDIO_PRESETS.white).backgroundColor)).toBeGreaterThan(75)
  })

  it('STUDIO_PRESETS.dark produces a dark background', () => {
    expect(getLightness(deriveStudioColors(STUDIO_PRESETS.dark).backgroundColor)).toBeLessThan(30)
  })
})
