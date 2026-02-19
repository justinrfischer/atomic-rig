/**
 * Procedural Texture Engine
 *
 * Generates THREE.CanvasTexture objects from ProceduralMap descriptors.
 * Runs entirely in the browser using HTML Canvas 2D API — no WebGL, no deps.
 *
 * Textures are cached by a hash of the descriptor to avoid redundant work.
 * The cache holds the last MAX_CACHE_SIZE textures; older entries are disposed.
 */

import * as THREE from 'three'
import type { ProceduralMap, ProceduralMapParams, MapVariant, RGBColor } from './materialTypes'

// ─── Cache ───────────────────────────────────────────────────────────────────

const MAX_CACHE_SIZE = 32
const textureCache = new Map<string, THREE.CanvasTexture>()
const cacheOrder: string[] = []  // LRU order

function getCacheKey(map: ProceduralMap): string {
  return JSON.stringify(map)
}

function evictOldest() {
  // cacheOrder.push has already happened before this call, so evict when
  // we exceed (not merely equal) the limit — holds exactly MAX_CACHE_SIZE.
  while (cacheOrder.length > MAX_CACHE_SIZE) {
    const oldest = cacheOrder.shift()!
    const tex = textureCache.get(oldest)
    if (tex) {
      tex.dispose()
      textureCache.delete(oldest)
    }
  }
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Get (or generate + cache) a THREE.CanvasTexture for the given ProceduralMap.
 * Safe to call every frame — returns cached texture instantly after first call.
 *
 * @param colorSpace - THREE.SRGBColorSpace for colour maps (albedo, emissive);
 *                     THREE.NoColorSpace for data maps (roughness, metalness,
 *                     normal, AO).  Defaults to NoColorSpace so callers that
 *                     omit it never silently gamma-correct data channels.
 */
export function getTexture(
  map: ProceduralMap,
  colorSpace: THREE.ColorSpace = THREE.NoColorSpace,
): THREE.CanvasTexture {
  const key = getCacheKey(map) + '\x00' + colorSpace
  if (textureCache.has(key)) {
    return textureCache.get(key)!
  }
  const tex = generateTexture(map, colorSpace)
  textureCache.set(key, tex)
  cacheOrder.push(key)
  evictOldest()
  return tex
}

/**
 * Generate a small data URL preview for the map. Used in UI thumbnails.
 * Always generates fresh (not cached) at small resolution for speed.
 */
export function getPreviewDataURL(map: ProceduralMap, size = 64): string {
  const previewMap: ProceduralMap = { ...map, resolution: 256 }
  const canvas = generateCanvas(previewMap, size)
  return canvas.toDataURL('image/png')
}

/**
 * Clear the entire texture cache (e.g. if memory is tight).
 */
export function clearTextureCache() {
  textureCache.forEach(tex => tex.dispose())
  textureCache.clear()
  cacheOrder.length = 0
}

// ─── Generation ──────────────────────────────────────────────────────────────

function generateTexture(map: ProceduralMap, colorSpace: THREE.ColorSpace): THREE.CanvasTexture {
  const size = map.resolution ?? 512
  const canvas = generateCanvas(map, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = colorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  return tex
}

function generateCanvas(map: ProceduralMap, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const imageData = ctx.createImageData(size, size)
  const data = imageData.data

  const p = map.params

  if (map.type === 'noise') {
    generateNoise(data, size, map.variant as import('./materialTypes').NoiseVariant, p)
  } else {
    generatePattern(data, size, map.variant as import('./materialTypes').PatternVariant, p)
  }

  ctx.putImageData(imageData, 0, 0)
  return canvas
}

// ─── PRNG (mulberry32) ───────────────────────────────────────────────────────

function mulberry32(seed: number) {
  return function () {
    seed |= 0
    seed = seed + 0x6d2b79f5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

// ─── Value Noise Lattice ─────────────────────────────────────────────────────

function buildLattice(gridSize: number, rand: () => number): Float32Array {
  const total = (gridSize + 1) * (gridSize + 1)
  const lattice = new Float32Array(total)
  for (let i = 0; i < total; i++) lattice[i] = rand()
  return lattice
}

function sampleLattice(lattice: Float32Array, gridSize: number, gx: number, gy: number): number {
  const x = ((gx % gridSize) + gridSize) % gridSize
  const y = ((gy % gridSize) + gridSize) % gridSize
  return lattice[y * (gridSize + 1) + x]
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function valueNoiseSample(lattice: Float32Array, gridSize: number, ux: number, uy: number): number {
  const ix = Math.floor(ux)
  const iy = Math.floor(uy)
  const fx = ux - ix
  const fy = uy - iy
  const u = fade(fx)
  const v = fade(fy)
  const v00 = sampleLattice(lattice, gridSize, ix,     iy    )
  const v10 = sampleLattice(lattice, gridSize, ix + 1, iy    )
  const v01 = sampleLattice(lattice, gridSize, ix,     iy + 1)
  const v11 = sampleLattice(lattice, gridSize, ix + 1, iy + 1)
  return lerp(lerp(v00, v10, u), lerp(v01, v11, u), v)
}

// ─── Noise Generators ────────────────────────────────────────────────────────

function generateNoise(
  data: Uint8ClampedArray,
  size: number,
  variant: import('./materialTypes').NoiseVariant,
  p: ProceduralMapParams
) {
  const scale     = p.scale      ?? 4
  const octaves   = Math.round(p.octaves   ?? 4)
  const contrast  = p.contrast   ?? 1
  const brightness = p.brightness ?? 0
  const seed      = p.seed       ?? 0

  const rand = mulberry32(seed + 1)
  const gridSize = Math.max(4, Math.round(scale) * 2)
  const lattice  = buildLattice(gridSize, rand)

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const ux = (px / size) * scale
      const uy = (py / size) * scale

      let val = 0

      if (variant === 'perlin' || variant === 'fbm') {
        let amp = 1, freq = 1, total = 0
        for (let o = 0; o < octaves; o++) {
          val   += valueNoiseSample(lattice, gridSize, ux * freq, uy * freq) * amp
          total += amp
          amp   *= 0.5
          freq  *= 2
        }
        val /= total
      } else if (variant === 'cellular') {
        // Worley-like: distance to nearest lattice point in grid
        val = worleyNoise(ux, uy, gridSize, seed)
      } else if (variant === 'voronoi') {
        // Second-nearest minus nearest for edge detection
        val = voronoiNoise(ux, uy, gridSize, seed)
      }

      // Apply contrast and brightness
      val = (val - 0.5) * contrast + 0.5 + brightness
      val = Math.max(0, Math.min(1, val))

      // Lerp between color2 (dark) and color1 (light)
      const c1 = (p.color1 ?? [1, 1, 1]) as [number, number, number]
      const c2 = (p.color2 ?? [0, 0, 0]) as [number, number, number]

      const i = (py * size + px) * 4
      data[i]     = Math.round((c2[0] + (c1[0] - c2[0]) * val) * 255)
      data[i + 1] = Math.round((c2[1] + (c1[1] - c2[1]) * val) * 255)
      data[i + 2] = Math.round((c2[2] + (c1[2] - c2[2]) * val) * 255)
      data[i + 3] = 255
    }
  }
}

function worleyNoise(ux: number, uy: number, gridSize: number, seed: number): number {
  // Jitter lattice cells and find closest centre.
  // seed is incorporated into the per-cell hash so changing it produces a
  // different pattern (previously the rand parameter was ignored entirely).
  let minDist = Infinity
  const cx = Math.floor(ux)
  const cy = Math.floor(uy)
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const gx = cx + dx
      const gy = cy + dy
      const cellSeed = (((gx * 1619) ^ (gy * 31337) ^ (seed * 97)) >>> 0)
      const r = mulberry32(cellSeed)
      const jx = gx + r()
      const jy = gy + r()
      const dist = Math.hypot(ux - jx, uy - jy)
      if (dist < minDist) minDist = dist
    }
  }
  return Math.max(0, Math.min(1, minDist))
}

function voronoiNoise(ux: number, uy: number, gridSize: number, seed: number): number {
  // seed is incorporated the same way as in worleyNoise.
  let d1 = Infinity, d2 = Infinity
  const cx = Math.floor(ux)
  const cy = Math.floor(uy)
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const gx = cx + dx
      const gy = cy + dy
      const cellSeed = (((gx * 1619) ^ (gy * 31337) ^ (seed * 97)) >>> 0)
      const r = mulberry32(cellSeed)
      const jx = gx + r()
      const jy = gy + r()
      const dist = Math.hypot(ux - jx, uy - jy)
      if (dist < d1) { d2 = d1; d1 = dist }
      else if (dist < d2) { d2 = dist }
    }
  }
  return Math.max(0, Math.min(1, (d2 - d1) * 2))
}

// ─── Pattern Generators ───────────────────────────────────────────────────────

function generatePattern(
  data: Uint8ClampedArray,
  size: number,
  variant: import('./materialTypes').PatternVariant,
  p: ProceduralMapParams
) {
  const scale  = p.scale  ?? 4
  const angle  = ((p.angle ?? 0) * Math.PI) / 180
  const ratio  = p.ratio  ?? 0.5
  const color1 = p.color1 ?? ([1, 1, 1] as RGBColor)
  const color2 = p.color2 ?? ([0, 0, 0] as RGBColor)

  const cosA = Math.cos(angle)
  const sinA = Math.sin(angle)

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      // Normalised UV (0–1)
      let u = px / size
      let v = py / size

      // Center, rotate, un-center
      u -= 0.5; v -= 0.5
      const ru = cosA * u - sinA * v
      const rv = sinA * u + cosA * v
      u = ru + 0.5; v = rv + 0.5

      // Tile
      const tu = ((u * scale) % 1 + 1) % 1
      const tv = ((v * scale) % 1 + 1) % 1

      let mask = 0  // 0 = color2, 1 = color1

      switch (variant) {
        case 'checker':
          mask = (Math.floor(u * scale) + Math.floor(v * scale)) % 2 === 0 ? 1 : 0
          break
        case 'stripes':
          mask = tu < ratio ? 1 : 0
          break
        case 'dots': {
          const du = tu - 0.5
          const dv = tv - 0.5
          mask = Math.hypot(du, dv) < ratio * 0.5 ? 1 : 0
          break
        }
        case 'brick': {
          const row = Math.floor(v * scale)
          const offset = row % 2 === 0 ? 0 : 0.5
          const bu = ((u * scale + offset) % 1 + 1) % 1
          const gapH = ratio * 0.1  // horizontal mortar
          const gapV = 0.1          // vertical mortar
          mask = bu > gapH && bu < (1 - gapH) && tv > gapV && tv < (1 - gapV) ? 1 : 0
          break
        }
        case 'hex': {
          // Offset hex grid
          const hx = u * scale
          const hy = v * scale * (2 / Math.sqrt(3))
          const row = Math.floor(hy)
          const offset2 = row % 2 === 0 ? 0 : 0.5
          const htu = ((hx + offset2) % 1 + 1) % 1
          const htv = ((hy) % 1 + 1) % 1
          const du2 = htu - 0.5
          const dv2 = htv - 0.5
          mask = Math.abs(du2) + Math.abs(dv2) * 0.6 < 0.35 ? 1 : 0
          break
        }
      }

      const c = mask === 1 ? color1 : color2
      const i = (py * size + px) * 4
      data[i]     = Math.round(c[0] * 255)
      data[i + 1] = Math.round(c[1] * 255)
      data[i + 2] = Math.round(c[2] * 255)
      data[i + 3] = 255
    }
  }
}

// ─── Test helpers ─────────────────────────────────────────────────────────────

/**
 * @internal — exported for unit tests only.
 *
 * Fills `data` (a Uint8ClampedArray of length size*size*4) with RGBA pixels
 * produced by the noise or pattern generator described by `map`.
 * Does NOT touch the DOM or THREE — safe in pure Node.js / vitest environments.
 */
export function _fillPixels(
  data: Uint8ClampedArray,
  size: number,
  map: ProceduralMap,
): void {
  const p = map.params
  if (map.type === 'noise') {
    generateNoise(data, size, map.variant as import('./materialTypes').NoiseVariant, p)
  } else {
    generatePattern(data, size, map.variant as import('./materialTypes').PatternVariant, p)
  }
}
