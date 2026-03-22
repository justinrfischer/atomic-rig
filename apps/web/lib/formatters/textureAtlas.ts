/**
 * Texture Atlas Formatter
 *
 * Bakes all bit materials into a single atlas per PBR channel and remaps UVs.
 * Runs after decimateMeshes (fewer tris = less UV waste in the atlas).
 * Skips when processing.atlasing.enabled is false.
 *
 * Channels baked:
 *   albedo        — baseColor texture or solid color  (sRGB canvas, flipY=false)
 *   ORM           — roughness (G) + metalness (B)     (linear canvas, flipY=false)
 *   normalMap     — tangent-space normals              (linear canvas, flipY=false)
 *   emissive      — emissiveMap or emissive × intensity (sRGB canvas, flipY=false)
 *
 * V-axis convention: all atlas canvases use flipY=false so UV v=0 maps to the
 * TOP of the canvas.  glTF-loaded source textures (flipY=false) are drawn
 * straight; Three.js CanvasTextures that have flipY=true are drawn vertically
 * flipped so the visible content lines up after the UV remap.
 *
 * UV remap: base UVs are frac()-clamped to [0,1] before being scaled into the
 * tile region, preserving the intended appearance of repeat-wrapped textures
 * inside a single tile slot.
 *
 * Atlas layout: equal-grid (ceil(√N) × ceil(N/cols) cells).
 */

import * as THREE from 'three'
import type { ComponentFormatter, ExportComponent, FormatterContext } from '../exportFormatter'

export const buildTextureAtlas: ComponentFormatter = {
  name: 'buildTextureAtlas',
  description: 'Packs all bit materials into a single atlas texture and remaps UVs.',

  apply(component) {
    return component
  },

  applyAll(components, context): ExportComponent[] {
    if (!context.processing.atlasing.enabled) {
      // Warn if full combining is active without atlasing — materials will be wrong
      if (context.processing.meshCombining === 'full') {
        context.meta.warnings.push(
          'Full mesh combining is on but texture atlasing is off — multiple materials on a ' +
          'single mesh may render incorrectly. Enable atlasing or switch to per-material combining.'
        )
      }
      return components
    }

    const resolution = context.processing.atlasing.resolution
    const bits = components.filter((c) => c.id !== 'skeleton')
    if (bits.length === 0) return components

    // -----------------------------------------------------------------------
    // 1. Collect unique materials from all bit meshes
    // -----------------------------------------------------------------------
    const matMap = new Map<string, THREE.Material>()
    for (const bit of bits) {
      const mats = Array.isArray(bit.mesh.material)
        ? bit.mesh.material
        : [bit.mesh.material]
      for (const mat of mats) {
        if (mat) matMap.set(mat.uuid, mat)
      }
    }
    const uniqueMats = [...matMap.values()]

    // Bail out when all bits already share a single material — no atlas needed
    if (uniqueMats.length <= 1) return components

    const n = uniqueMats.length
    const cols = Math.ceil(Math.sqrt(n))
    const rows = Math.ceil(n / cols)
    const tileW = Math.floor(resolution / cols)
    const tileH = Math.floor(resolution / rows)

    // -----------------------------------------------------------------------
    // 2. Create atlas canvases — one per PBR channel
    // -----------------------------------------------------------------------
    const makeCanvas = () => {
      const c = document.createElement('canvas')
      c.width  = resolution
      c.height = resolution
      return c
    }

    const albedoCanvas   = makeCanvas()
    const ormCanvas      = makeCanvas()
    const normalCanvas   = makeCanvas()
    const emissiveCanvas = makeCanvas()

    const albedoCtx   = albedoCanvas.getContext('2d')!
    const ormCtx      = ormCanvas.getContext('2d')!
    const normalCtx   = normalCanvas.getContext('2d')!
    const emissiveCtx = emissiveCanvas.getContext('2d')!

    // Pre-fill normal canvas with the flat-normal colour (128, 128, 255)
    normalCtx.fillStyle = 'rgb(128,128,255)'
    normalCtx.fillRect(0, 0, resolution, resolution)

    // Pre-fill ORM canvas with default roughness=1 (G=255), metalness=0 (B=0)
    // R channel (AO) defaults to 255 (no occlusion).
    ormCtx.fillStyle = 'rgb(255,255,0)'
    ormCtx.fillRect(0, 0, resolution, resolution)

    let hasNormalMap  = false
    let hasEmission   = false

    uniqueMats.forEach((mat, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x   = col * tileW
      const y   = row * tileH

      bakeAlbedoTile   (albedoCtx,   mat as THREE.MeshStandardMaterial, x, y, tileW, tileH)
      bakeOrmTile      (ormCtx,      mat as THREE.MeshStandardMaterial, x, y, tileW, tileH)
      if (bakeNormalTile(normalCtx,  mat as THREE.MeshStandardMaterial, x, y, tileW, tileH)) {
        hasNormalMap = true
      }
      if (bakeEmissiveTile(emissiveCtx, mat as THREE.MeshStandardMaterial, x, y, tileW, tileH)) {
        hasEmission = true
      }
    })

    // -----------------------------------------------------------------------
    // 3. Build Three.js textures from canvases
    // -----------------------------------------------------------------------
    const makeAtlasTexture = (canvas: HTMLCanvasElement, colorSpace: THREE.ColorSpace): THREE.CanvasTexture => {
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = colorSpace
      // flipY=false: UV v=0 → top of canvas, matching glTF & the V offset maths below
      tex.flipY = false
      return tex
    }

    const albedoTex   = makeAtlasTexture(albedoCanvas,   THREE.SRGBColorSpace)
    const ormTex      = makeAtlasTexture(ormCanvas,      THREE.LinearSRGBColorSpace)
    const normalTex   = hasNormalMap ? makeAtlasTexture(normalCanvas, THREE.LinearSRGBColorSpace) : null
    const emissiveTex = hasEmission  ? makeAtlasTexture(emissiveCanvas, THREE.SRGBColorSpace)     : null

    const atlasMat = new THREE.MeshPhysicalMaterial({
      map:           albedoTex,
      roughnessMap:  ormTex,         // Three.js reads roughness from G channel
      metalnessMap:  ormTex,         // Three.js reads metalness from B channel
      ...(normalTex   ? { normalMap: normalTex }                                                               : {}),
      ...(emissiveTex ? { emissiveMap: emissiveTex, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 1 } : {}),
    })

    // Build UUID → tile-index lookup
    const matIndex = new Map<string, number>()
    uniqueMats.forEach((mat, i) => matIndex.set(mat.uuid, i))

    // -----------------------------------------------------------------------
    // 4. Remap UVs per component and replace material with atlas material
    //
    // V-axis: atlasTexture.flipY = false means canvas y=0 → UV v=0 (top of the
    // canvas row, matching glTF UV convention).  vOffset = row / rows is correct.
    //
    // UVs are frac()-clamped to [0,1] before scaling so that repeat-wrapped
    // coordinates (e.g. 0.0–2.0 tiling) stay inside the tile's canvas region
    // rather than spilling into adjacent (potentially empty) tiles.
    // -----------------------------------------------------------------------
    return components.map((comp) => {
      if (comp.id === 'skeleton') return comp

      const geom    = comp.mesh.geometry.clone()
      const uvAttr  = geom.attributes.uv
      const newUV   = uvAttr ? new Float32Array((uvAttr.array as Float32Array).length) : null

      if (newUV && uvAttr) {
        const uvArray = uvAttr.array as Float32Array

        if (Array.isArray(comp.mesh.material) && geom.groups.length > 0 && geom.index) {
          // ----------------------------------------------------------------
          // Multi-group merged mesh — remap per group using its materialIndex
          // ----------------------------------------------------------------
          newUV.set(uvArray)
          const mats     = comp.mesh.material as THREE.Material[]
          const indexArr = geom.index.array

          for (const group of geom.groups) {
            const mat = mats[group.materialIndex ?? 0]
            if (!mat) continue
            const tileIdx = matIndex.get(mat.uuid) ?? 0
            const col = tileIdx % cols
            const row = Math.floor(tileIdx / cols)
            const uOffset = col / cols
            const vOffset = row / rows
            const uScale  = 1 / cols
            const vScale  = 1 / rows

            const visited = new Set<number>()
            for (let i = group.start; i < group.start + group.count; i++) {
              const vi = indexArr[i]
              if (visited.has(vi)) continue
              visited.add(vi)
              // frac() — keep within [0,1] before scaling into tile
              const u = uvArray[vi * 2]     - Math.floor(uvArray[vi * 2])
              const v = uvArray[vi * 2 + 1] - Math.floor(uvArray[vi * 2 + 1])
              newUV[vi * 2]     = uOffset + u * uScale
              newUV[vi * 2 + 1] = vOffset + v * vScale
            }
          }
        } else {
          // ----------------------------------------------------------------
          // Single-material mesh
          // ----------------------------------------------------------------
          const rawMat  = Array.isArray(comp.mesh.material) ? comp.mesh.material[0] : comp.mesh.material
          const tileIdx = matIndex.get((rawMat as THREE.Material | undefined)?.uuid ?? '') ?? 0
          const col     = tileIdx % cols
          const row     = Math.floor(tileIdx / cols)
          const uOffset = col / cols
          const vOffset = row / rows
          const uScale  = 1 / cols
          const vScale  = 1 / rows

          for (let i = 0; i < uvArray.length; i += 2) {
            const u = uvArray[i]     - Math.floor(uvArray[i])
            const v = uvArray[i + 1] - Math.floor(uvArray[i + 1])
            newUV[i]     = uOffset + u * uScale
            newUV[i + 1] = vOffset + v * vScale
          }
        }

        geom.setAttribute('uv', new THREE.BufferAttribute(newUV, 2))
      }

      // Create a fresh Mesh preserving the world transform from the live scene
      // (mesh.clone() resets matrixWorld to identity which breaks downstream baking)
      comp.mesh.updateWorldMatrix(true, false)
      const newMesh = new THREE.Mesh(geom, atlasMat)
      newMesh.name          = comp.mesh.name
      newMesh.userData      = { ...comp.mesh.userData }
      newMesh.matrix.copy(comp.mesh.matrixWorld)
      newMesh.matrixWorld.copy(comp.mesh.matrixWorld)
      newMesh.matrixAutoUpdate = false
      return { ...comp, mesh: newMesh }
    })
  },
}

// ---------------------------------------------------------------------------
// Per-tile PBR baking helpers
// ---------------------------------------------------------------------------

/**
 * Draw a texture image into a canvas tile, handling the V-flip difference
 * between flipY=true sources (Three.js CanvasTexture default) and the atlas
 * which always uses flipY=false.
 *
 * flipY=true source:  canvas y=0 maps to UV v=0 BOTTOM → must flip before baking
 * flipY=false source: canvas y=0 maps to UV v=0 TOP    → draw straight
 */
function drawTileImage(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  x: number, y: number, w: number, h: number,
  sourceFlipY: boolean
): boolean {
  try {
    if (sourceFlipY) {
      // Flip vertically within the tile region so the resulting atlas tile is
      // right-side-up when sampled with flipY=false UV convention (v=0 = top).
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

/** Convert a Three.js linear-space (0–1) color component to an sRGB byte (0–255). */
function linearToSRGB255(v: number): number {
  const c = Math.max(0, Math.min(1, v))
  // IEC 61966-2-1 sRGB transfer function
  return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255)
}

/** Bake albedo (baseColor) channel into a tile on the atlas canvas. */
function bakeAlbedoTile(
  ctx: CanvasRenderingContext2D,
  mat: THREE.MeshStandardMaterial,
  x: number, y: number, w: number, h: number
): void {
  if (mat?.map?.image) {
    const flipY = (mat.map as THREE.Texture).flipY !== false
    if (drawTileImage(ctx, mat.map.image as CanvasImageSource, x, y, w, h, flipY)) return
  }
  // Solid colour fallback — mat.color is in linear space, canvas expects sRGB
  const c = mat?.color ?? new THREE.Color(1, 1, 1)
  ctx.fillStyle = `rgb(${linearToSRGB255(c.r)},${linearToSRGB255(c.g)},${linearToSRGB255(c.b)})`
  ctx.fillRect(x, y, w, h)
}

/**
 * Bake ORM (Occlusion=R, Roughness=G, Metalness=B) channel into a tile.
 *
 * When roughnessMap === metalnessMap (standard glTF combined ORM texture) the
 * source image already carries R/G/B in the correct slots — drawImage directly.
 * Otherwise fall back to a solid-colour tile encoding the scalar roughness and
 * metalness values in the G and B channels respectively (R=255 = no occlusion).
 */
function bakeOrmTile(
  ctx: CanvasRenderingContext2D,
  mat: THREE.MeshStandardMaterial,
  x: number, y: number, w: number, h: number
): void {
  const roughTex = mat?.roughnessMap as THREE.Texture | null | undefined
  const metalTex = mat?.metalnessMap as THREE.Texture | null | undefined

  // Combined ORM / metallicRoughness texture (glTF standard) — use directly
  if (roughTex?.image && roughTex === metalTex) {
    const flipY = roughTex.flipY !== false
    if (drawTileImage(ctx, roughTex.image as CanvasImageSource, x, y, w, h, flipY)) return
  }

  // Solid ORM from scalar values: AO=1(R=255), roughness→G, metalness→B
  const roughness = Math.round(Math.max(0, Math.min(1, mat?.roughness ?? 1)) * 255)
  const metalness = Math.round(Math.max(0, Math.min(1, mat?.metalness ?? 0)) * 255)
  ctx.fillStyle = `rgb(255,${roughness},${metalness})`
  ctx.fillRect(x, y, w, h)
}

/**
 * Bake the normal map channel into a tile.
 * Returns true if any normal data was written (caller tracks whether a normal
 * atlas is worth including in the final material).
 */
function bakeNormalTile(
  ctx: CanvasRenderingContext2D,
  mat: THREE.MeshStandardMaterial,
  x: number, y: number, w: number, h: number
): boolean {
  const normalTex = mat?.normalMap as THREE.Texture | null | undefined
  if (normalTex?.image) {
    const flipY = normalTex.flipY !== false
    if (drawTileImage(ctx, normalTex.image as CanvasImageSource, x, y, w, h, flipY)) return true
  }
  // Flat normal (0,0,1) → rgb(128,128,255) — caller pre-filled canvas with this
  return false
}

/**
 * Bake emissive channel into a tile.
 * Returns true if the tile contains non-zero emission.
 */
function bakeEmissiveTile(
  ctx: CanvasRenderingContext2D,
  mat: THREE.MeshStandardMaterial,
  x: number, y: number, w: number, h: number
): boolean {
  const emissiveTex = mat?.emissiveMap as THREE.Texture | null | undefined
  if (emissiveTex?.image) {
    const flipY = emissiveTex.flipY !== false
    if (drawTileImage(ctx, emissiveTex.image as CanvasImageSource, x, y, w, h, flipY)) return true
  }

  const e  = mat?.emissive ?? new THREE.Color(0, 0, 0)
  const ei = mat?.emissiveIntensity ?? 1
  const er = linearToSRGB255(e.r * ei)
  const eg = linearToSRGB255(e.g * ei)
  const eb = linearToSRGB255(e.b * ei)
  if (er === 0 && eg === 0 && eb === 0) return false

  ctx.fillStyle = `rgb(${er},${eg},${eb})`
  ctx.fillRect(x, y, w, h)
  return true
}
