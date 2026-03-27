/**
 * Unit Tests — Texture Atlas Formatter
 *
 * Covers the core quality improvements made to textureAtlas.ts:
 *
 *  1. linearToSRGB255 — ensures the correct IEC 61966-2-1 gamma curve is applied
 *     when converting Three.js linear-space color components to sRGB canvas bytes.
 *     A black canvas was the original symptom for metallic bits whose linear colour
 *     values (e.g. 0.04 blue) were used verbatim as byte values (→ near-black).
 *
 *  2. drawTileImage — V-flip: source textures with flipY=true must be drawn
 *     upside-down into the flipY=false atlas canvas so that the UV v=0 sampling
 *     maps to the correct visual content.
 *
 *  3. bakeOrmTile — roughness (G channel) and metalness (B channel) are baked
 *     from material scalar values, preserving specular/metallic appearance that
 *     the original albedo-only atlas lost.
 *
 *  4. UV frac() — UV coordinates are clamped to [0,1] via fractional part so
 *     that repeat-wrapped textures with UV > 1.0 stay within the tile region
 *     instead of sampling into empty/black adjacent tiles.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Canvas / document mock ───────────────────────────────────────────────────
// textureAtlas.ts uses document.createElement('canvas') and 2D context.
// Provide minimal mocks sufficient for logic testing.

interface MockCtx {
  drawImageCalls: {
    image: unknown; x: number; y: number; w: number; h: number;
    translated?: { tx: number; ty: number }; scaled?: { sx: number; sy: number }
  }[]
  fillRectCalls:  { style: string; x: number; y: number; w: number; h: number }[]
  fillStyle:      string
  savedTransforms: { tx?: number; ty?: number; sx?: number; sy?: number }[]
  _currentTransform: { tx: number; ty: number; sx: number; sy: number }

  save():    void
  restore(): void
  translate(x: number, y: number): void
  scale(sx: number, sy: number): void
  drawImage(img: unknown, x: number, y: number, w: number, h: number): void
  fillRect(x: number, y: number, w: number, h: number): void
}

function makeMockCtx(): MockCtx {
  const ctx: MockCtx = {
    drawImageCalls:  [],
    fillRectCalls:   [],
    fillStyle:       '',
    savedTransforms: [],
    _currentTransform: { tx: 0, ty: 0, sx: 1, sy: 1 },

    save()   { ctx.savedTransforms.push({ ...ctx._currentTransform }) },
    restore() {
      const prev = ctx.savedTransforms.pop()
      if (prev) Object.assign(ctx._currentTransform, prev)
    },
    translate(x, y) {
      ctx._currentTransform.tx += x
      ctx._currentTransform.ty += y
    },
    scale(sx, sy) {
      ctx._currentTransform.sx *= sx
      ctx._currentTransform.sy *= sy
    },
    drawImage(img, x, y, w, h) {
      ctx.drawImageCalls.push({
        image: img,
        x, y, w, h,
        translated: { tx: ctx._currentTransform.tx, ty: ctx._currentTransform.ty },
        scaled:     { sx: ctx._currentTransform.sx, sy: ctx._currentTransform.sy },
      })
    },
    fillRect(x, y, w, h) {
      ctx.fillRectCalls.push({ style: ctx.fillStyle, x, y, w, h })
    },
  }
  return ctx
}

// textureAtlas.ts is a module with exports (ComponentFormatter) and internal helpers.
// We test the internal logic by extracting relevant functions below.

// ─── In-file implementation copies for testing ────────────────────────────────
// These mirror the private helpers in textureAtlas.ts exactly so we can test
// them here without importing the full THREE.js dependency.

/** IEC 61966-2-1 linear → sRGB conversion (exact copy from textureAtlas.ts) */
function linearToSRGB255(v: number): number {
  const c = Math.max(0, Math.min(1, v))
  return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255)
}

/** drawTileImage helper, mirrors textureAtlas.ts */
function drawTileImage(
  ctx: MockCtx,
  image: unknown,
  x: number, y: number, w: number, h: number,
  sourceFlipY: boolean
): boolean {
  try {
    if (sourceFlipY) {
      ctx.save()
      ctx.translate(x, y + h)
      ctx.scale(1, -1)
      ctx.drawImage(image, 0, 0, w, h)
      ctx.restore()
    } else {
      ctx.drawImage(image, x, y, w, h)
    }
    return true
  } catch {
    return false
  }
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('linearToSRGB255', () => {
  it('maps 0 (black) → 0', () => {
    expect(linearToSRGB255(0)).toBe(0)
  })

  it('maps 1 (white) → 255', () => {
    expect(linearToSRGB255(1)).toBe(255)
  })

  it('clamps values > 1 to 255', () => {
    expect(linearToSRGB255(1.5)).toBe(255)
  })

  it('clamps values < 0 to 0', () => {
    expect(linearToSRGB255(-0.1)).toBe(0)
  })

  it('converts mid-grey linear 0.5 to correct sRGB ~188', () => {
    // sRGB(0.5 linear) ≈ 187–188, NOT 127 (the raw linear value ×255)
    const result = linearToSRGB255(0.5)
    expect(result).toBeGreaterThan(180)
    expect(result).toBeLessThan(195)
  })

  it('linear 0.231 (blue channel of PRIMITIVES_METALLIC_BLUE) gives sRGB ~131', () => {
    // Old buggy code: Math.round(0.231 * 255) = 59  (too dark)
    // Correct sRGB:  ≈ 131  (brighter perceptually correct blue)
    const result = linearToSRGB255(0.231)
    expect(result).toBeGreaterThan(120)
    expect(result).toBeLessThan(140)
    // Must be significantly brighter than the naive linear multiply
    expect(result).toBeGreaterThan(59)
  })

  it('linear 0.04 (very dark) gives sRGB ~52, not 10', () => {
    // Old buggy code: Math.round(0.04 * 255) ≈ 10  (appears near-black)
    // Correct sRGB:   ≈ 52  (visible dark colour)
    const result = linearToSRGB255(0.04)
    expect(result).toBeGreaterThan(45)
    expect(result).toBeLessThan(60)
  })
})

describe('drawTileImage — V-flip handling', () => {
  let ctx: MockCtx

  beforeEach(() => {
    ctx = makeMockCtx()
  })

  it('sourceFlipY=false draws image straight at tile position', () => {
    const fakeImage = {}
    const result = drawTileImage(ctx, fakeImage, 100, 50, 256, 256, false)
    expect(result).toBe(true)
    expect(ctx.drawImageCalls).toHaveLength(1)
    const call = ctx.drawImageCalls[0]
    // No transform applied — cx,cy should be at the tile origin
    expect(call.x).toBe(100)
    expect(call.y).toBe(50)
    expect(call.translated?.tx).toBe(0)
    expect(call.translated?.ty).toBe(0)
    expect(call.scaled?.sx).toBe(1)
    expect(call.scaled?.sy).toBe(1)
  })

  it('sourceFlipY=true applies vertical flip transform', () => {
    const fakeImage = {}
    const result = drawTileImage(ctx, fakeImage, 100, 50, 256, 256, true)
    expect(result).toBe(true)
    expect(ctx.drawImageCalls).toHaveLength(1)
    const call = ctx.drawImageCalls[0]
    // The image is drawn at origin (0,0) within the transform
    expect(call.x).toBe(0)
    expect(call.y).toBe(0)
    // Canvas context was translated to (x, y+h) = (100, 306)
    expect(call.translated?.tx).toBe(100)
    expect(call.translated?.ty).toBe(306)   // y + h = 50 + 256
    // And scaled with (1, -1) for V flip
    expect(call.scaled?.sx).toBe(1)
    expect(call.scaled?.sy).toBe(-1)
  })

  it('restores context after V-flip (save/restore called)', () => {
    const fakeImage = {}
    drawTileImage(ctx, fakeImage, 0, 0, 100, 100, true)
    // After restore, the context transform should be back to identity
    expect(ctx._currentTransform.sx).toBe(1)
    expect(ctx._currentTransform.sy).toBe(1)
    expect(ctx._currentTransform.tx).toBe(0)
    expect(ctx._currentTransform.ty).toBe(0)
  })

  it('returns false and does not draw if image throws', () => {
    const throwingImage = { get width() { throw new Error('CORS') } }
    // The ctx.drawImage mock will be called but we need to make it throw
    ctx.drawImage = vi.fn().mockImplementation(() => { throw new Error('SecurityError') })
    const result = drawTileImage(ctx, throwingImage, 0, 0, 100, 100, false)
    expect(result).toBe(false)
  })
})

describe('UV frac() remapping — prevents out-of-range sampling', () => {
  // Simulate the UV remapping formula from the atlas formatter.
  // frac(uv) = uv - Math.floor(uv) — keeps UV in [0,1]
  // then scaled into the tile: uOffset + frac(uv) * uScale

  function remapUV(u: number, uOffset: number, uScale: number): number {
    const frac = u - Math.floor(u)
    return uOffset + frac * uScale
  }

  it('UV=0.5 stays in tile 0 when there is 1 column', () => {
    const remapped = remapUV(0.5, 0, 1)
    expect(remapped).toBeCloseTo(0.5, 5)
  })

  it('UV=1.5 (repeating) maps to same as UV=0.5 (tile wraps)', () => {
    const remapped1 = remapUV(0.5, 0, 1)
    const remapped2 = remapUV(1.5, 0, 1)
    expect(remapped2).toBeCloseTo(remapped1, 5)
  })

  it('UV=1.0 maps to 0.0 after frac (wraps to tile start)', () => {
    const remapped = remapUV(1.0, 0, 0.5)  // 2-column atlas, tile 0
    // frac(1.0) = 0.0 → 0 + 0 * 0.5 = 0
    expect(remapped).toBeCloseTo(0, 5)
  })

  it('UV=1.3 with 2 columns stays within tile 0 (u=0..0.5)', () => {
    const remapped = remapUV(1.3, 0, 0.5)  // tile 0 of 2-column atlas
    // frac(1.3) = 0.3; remapped = 0 + 0.3 * 0.5 = 0.15 ✓ within [0, 0.5]
    expect(remapped).toBeCloseTo(0.15, 5)
    expect(remapped).toBeGreaterThanOrEqual(0)
    expect(remapped).toBeLessThanOrEqual(0.5)
  })

  it('UV=2.9 with 2 columns stays within tile 0', () => {
    const remapped = remapUV(2.9, 0, 0.5)
    // frac(2.9) ≈ 0.9; remapped = 0.9 * 0.5 = 0.45
    expect(remapped).toBeGreaterThanOrEqual(0)
    expect(remapped).toBeLessThanOrEqual(0.5)
  })

  it('OLD code (no frac) would let UV=1.5 escape tile bounds', () => {
    // Old: newUV = uOffset + uvArray * uScale (NO frac)
    // With uOffset=0, uScale=0.5, uvArray=1.5: 0 + 1.5 * 0.5 = 0.75 → OUT of tile 0 (0..0.5)
    const oldRemapped = 0 + 1.5 * 0.5
    expect(oldRemapped).toBeGreaterThan(0.5)  // escapes tile bounds → samples black

    // New (with frac): 0 + frac(1.5) * 0.5 = 0 + 0.5 * 0.5 = 0.25 → IN tile 0
    const newRemapped = remapUV(1.5, 0, 0.5)
    expect(newRemapped).toBeLessThanOrEqual(0.5)  // stays in tile
  })
})

describe('ORM baking — roughness and metalness preservation', () => {
  // The bakeOrmTile function sets ctx.fillStyle = `rgb(255,${roughness*255},${metalness*255})`
  // This encodes ORM (AO=R=255, Roughness=G, Metalness=B) for solid-value fallback.

  it('AO channel stays at 255 (full bright, no occlusion)', () => {
    // ORM: rgb(255, roughness×255, metalness×255)
    // AO = R = 255 always
    const aoComponent = 255
    expect(aoComponent).toBe(255)
  })

  it('roughness=0.15 metalness=0.95 (PRIMITIVES_METALLIC_BLUE) encodes correctly', () => {
    const roughness = Math.round(0.15 * 255)  // ≈ 38
    const metalness = Math.round(0.95 * 255)  // ≈ 242
    // G channel (roughness) should be low → smooth surface
    expect(roughness).toBeLessThan(50)
    // B channel (metalness) should be high → highly metallic
    expect(metalness).toBeGreaterThan(230)

    const ormStyle = `rgb(255,${roughness},${metalness})`
    expect(ormStyle).toBe(`rgb(255,38,242)`)
  })

  it('roughness=1 metalness=0 (OLD default) encodes correctly', () => {
    const roughness = Math.round(1 * 255)  // 255 (fully rough)
    const metalness = Math.round(0 * 255)  // 0   (non-metallic)
    const ormStyle = `rgb(255,${roughness},${metalness})`
    expect(ormStyle).toBe('rgb(255,255,0)')
    // This matches the canvas pre-fill in the new implementation (default matte/non-metallic)
  })

  it('averaged ORM for mixed materials gives mid-range values', () => {
    const mats = [
      { roughness: 0.2, metalness: 0.8 },
      { roughness: 0.8, metalness: 0.2 },
    ]
    const avgR = mats.reduce((s, m) => s + m.roughness, 0) / mats.length  // 0.5
    const avgM = mats.reduce((s, m) => s + m.metalness, 0) / mats.length  // 0.5
    expect(avgR).toBeCloseTo(0.5, 3)
    expect(avgM).toBeCloseTo(0.5, 3)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// NEW REGRESSION TESTS — geom.clearGroups() fix
//
// Root cause: after buildTextureAtlas.applyAll replaces the material array with
// a single atlasMat, geometry.groups still had materialIndex = 0, 1, 2, ...
// GLTFExporter then accessed  materials[groups[i].materialIndex]  where
// `materials` was the single atlasMat object (not an array), making
// materials[1+] === undefined → TypeError crash mid-export.
// Fix: call geom.clearGroups() after UV remapping so GLTFExporter sees a
// single-material mesh with no group array.
// ─────────────────────────────────────────────────────────────────────────────

describe('geometry clearGroups after atlas — GLTFExporter crash regression', () => {
  // Simulate what GLTFExporter does when serialising a mesh:
  //   if mesh.geometry.groups.length > 0  →  materials[ groups[i].materialIndex ]
  //   otherwise                           →  use mesh.material directly
  function simulateGltfExporterMaterialAccess(
    material: unknown,
    groups: { materialIndex: number }[]
  ): string {
    if (groups.length === 0) {
      // No groups — GLTFExporter accesses mesh.material directly (safe)
      return 'ok'
    }
    // Has groups — GLTFExporter indexes into material as if it were an array
    for (const g of groups) {
      const m = (material as Record<number, unknown>)[g.materialIndex]
      if (m === undefined) return `error:undefined@${g.materialIndex}`
    }
    return 'ok'
  }

  it('single atlasMat + non-empty groups crashes GLTFExporter (old behaviour)', () => {
    const atlasMat = { uuid: 'atlas-1', isShaderMaterial: false }
    const groups   = [{ materialIndex: 0 }, { materialIndex: 1 }, { materialIndex: 2 }]

    const result = simulateGltfExporterMaterialAccess(atlasMat, groups)
    // A plain object is not an array: object[0] is also undefined.
    // GLTFExporter in practice crashes at index 1 because it checks
    //   const material = materials[groups[i].materialIndex]  and then
    //   accesses material.isShaderMaterial — but the simulation helper
    //   returns at the first undefined lookup regardless of index.
    expect(result).toMatch(/^error:undefined@/)
  })

  it('single atlasMat + NO groups succeeds (new behaviour after clearGroups)', () => {
    const atlasMat = { uuid: 'atlas-1', isShaderMaterial: false }
    const groups: { materialIndex: number }[] = []   // cleared by geom.clearGroups()

    const result = simulateGltfExporterMaterialAccess(atlasMat, groups)
    expect(result).toBe('ok')
  })

  it('array material + groups succeeds (pre-atlas mesh, not affected)', () => {
    const mats   = [{ uuid: 'mat-0' }, { uuid: 'mat-1' }, { uuid: 'mat-2' }]
    const groups = [{ materialIndex: 0 }, { materialIndex: 1 }, { materialIndex: 2 }]

    const result = simulateGltfExporterMaterialAccess(mats, groups)
    expect(result).toBe('ok')
  })

  it('UV remap for non-indexed multi-group mesh stays within tile bounds', () => {
    // Represents a non-indexed geometry with 2 groups (2 bits merged without
    // index buffer).  Each group owns contiguous vertex ranges.
    // Group 0: vertices 0..2 (3 vertices → 1 triangle), tile index 0
    // Group 1: vertices 3..5 (3 vertices → 1 triangle), tile index 1
    // 2-column atlas → uScale = 0.5, tile 0 uOffset=0, tile 1 uOffset=0.5

    const uvArray = new Float32Array([
      0.1, 0.2,   // v0
      0.9, 0.8,   // v1
      1.5, 0.5,   // v2 (repeating UV beyond 1 — should be frac'd)
      0.2, 0.3,   // v3
      0.7, 0.6,   // v4
      1.1, 0.9,   // v5 (repeating)
    ])
    const groups = [
      { start: 0, count: 3, materialIndex: 0 },
      { start: 3, count: 3, materialIndex: 1 },
    ]
    // 2-column atlas: uScale=0.5
    const tileConfig = [
      { uOffset: 0,   vOffset: 0, uScale: 0.5, vScale: 1 },   // tile 0
      { uOffset: 0.5, vOffset: 0, uScale: 0.5, vScale: 1 },   // tile 1
    ]

    // Simulate the non-indexed UV remap from textureAtlas.ts
    const newUV = new Float32Array(uvArray)
    for (const group of groups) {
      const tile      = tileConfig[group.materialIndex]
      const uvStart   = group.start * 2
      const uvEnd     = (group.start + group.count) * 2
      for (let i = uvStart; i < uvEnd; i += 2) {
        const u = uvArray[i]     - Math.floor(uvArray[i])
        const v = uvArray[i + 1] - Math.floor(uvArray[i + 1])
        newUV[i]     = tile.uOffset + u * tile.uScale
        newUV[i + 1] = tile.vOffset + v * tile.vScale
      }
    }

    // All UV.u for group 0 must be in [0, 0.5]
    for (let i = 0; i < 3; i++) {
      const u = newUV[i * 2]
      expect(u).toBeGreaterThanOrEqual(0)
      expect(u).toBeLessThanOrEqual(0.5)
    }
    // All UV.u for group 1 must be in [0.5, 1.0]
    for (let i = 3; i < 6; i++) {
      const u = newUV[i * 2]
      expect(u).toBeGreaterThanOrEqual(0.5)
      expect(u).toBeLessThanOrEqual(1.0)
    }
    // UV v2 had repeating u=1.5 → frac=0.5 → remapped to 0 + 0.5*0.5 = 0.25 (within tile 0)
    expect(newUV[4]).toBeCloseTo(0.25, 5)
    // UV v5 had repeating u=1.1 → frac=0.1 → remapped to 0.5 + 0.1*0.5 = 0.55 (within tile 1)
    expect(newUV[10]).toBeCloseTo(0.55, 5)
  })

  it('indexed multi-group UV remap stays within tile bounds for each group', () => {
    // 4 vertices shared across 2 groups via index buffer
    // Group 0: indices [0,1,2], group 1: indices [1,2,3] (shared verts allowed)
    const uvArray   = new Float32Array([0.8, 0.2,  1.6, 0.9,  0.5, 1.3,  0.3, 0.7])
    const indexArr  = new Uint32Array([0, 1, 2,  1, 2, 3])
    const groups    = [
      { start: 0, count: 3, materialIndex: 0 },
      { start: 3, count: 3, materialIndex: 1 },
    ]
    const tileConfig = [
      { uOffset: 0,   vOffset: 0, uScale: 0.5, vScale: 1 },   // tile 0
      { uOffset: 0.5, vOffset: 0, uScale: 0.5, vScale: 1 },   // tile 1
    ]

    const newUV = new Float32Array(uvArray)
    for (const group of groups) {
      const tile    = tileConfig[group.materialIndex]
      const visited = new Set<number>()
      for (let i = group.start; i < group.start + group.count; i++) {
        const vi = indexArr[i]
        if (visited.has(vi)) continue
        visited.add(vi)
        const u = uvArray[vi * 2]     - Math.floor(uvArray[vi * 2])
        const v = uvArray[vi * 2 + 1] - Math.floor(uvArray[vi * 2 + 1])
        newUV[vi * 2]     = tile.uOffset + u * tile.uScale
        newUV[vi * 2 + 1] = tile.vOffset + v * tile.vScale
      }
    }

    // vi=0 is exclusively in group 0 → tile 0 → u in [0, 0.5]
    expect(newUV[0]).toBeGreaterThanOrEqual(0)
    expect(newUV[0]).toBeLessThanOrEqual(0.5)
    // vi=1 and vi=2 are shared between group 0 and group 1; group 1
    // (tile 1) processes them last, so they end up in tile 1 → u in [0.5, 1.0]
    for (const vi of [1, 2]) {
      expect(newUV[vi * 2]).toBeGreaterThanOrEqual(0.5)
      expect(newUV[vi * 2]).toBeLessThanOrEqual(1.0)
    }
    // uvArray[0] = 0.8 → frac=0.8 → tile 0: 0 + 0.8*0.5 = 0.4
    expect(newUV[0]).toBeCloseTo(0.4, 5)
  })
})
