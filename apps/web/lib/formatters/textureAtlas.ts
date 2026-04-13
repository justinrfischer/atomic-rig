/**
 * Texture Atlas Formatter
 *
 * Bakes all bit materials into a single atlas per PBR channel and remaps UVs.
 * Runs after decimateMeshes (fewer tris = less UV waste in the atlas).
 * Skips when processing.atlasing.enabled is false.
 *
 * Channels baked:
 *   albedo        — baseColor texture × color tint   (sRGB canvas, flipY=false)
 *   ORM           — roughness (G) + metalness (B)     (linear canvas, flipY=false)
 *   normalMap     — tangent-space normals              (linear canvas, flipY=false)
 *   emissive      — emissiveMap or emissive × intensity (sRGB canvas, flipY=false)
 *
 * Quality notes:
 *   - Color tint is multiplied on top of any albedo texture (not discarded).
 *   - ORM scalar values (roughness, metalness) modulate the baked tile when no
 *     map is present. When a combined ORM map IS present, atlas mat scalars are
 *     set to 1.0 so the map drives the full range.
 *   - AO is wired to aoMap (R channel of the ORM texture).
 *   - Advanced material properties (clearcoat, transmission, sheen, iridescence,
 *     side, transparency) are derived from all source materials and applied to
 *     the shared atlas material where compatible.
 *   - A 1-pixel border is added around each tile to prevent UV-seam bleeding.
 *
 * V-axis convention: all atlas canvases use flipY=false so UV v=0 maps to the
 * TOP of the canvas.  glTF-loaded source textures (flipY=false) are drawn
 * straight; Three.js CanvasTextures that have flipY=true are drawn vertically
 * flipped so the visible content lines up after the UV remap.
 *
 * UV remap: base UVs are frac()-clamped to [0,1] before being scaled into the
 * tile's *inner* region (excluding border pixels), preserving the intended
 * appearance of repeat-wrapped textures inside a single tile slot.
 *
 * Atlas layout: equal-grid (ceil(√N) × ceil(N/cols) cells).
 */

import * as THREE from 'three'
import type { ComponentFormatter, ExportComponent, FormatterContext } from '../exportFormatter'
import { toCompactFloat32 } from './meshDecimator'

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
    if (uniqueMats.length <= 1) {
      console.log(`[atlas] Skipping — only ${uniqueMats.length} unique material(s), no atlas needed`)
      return components
    }

    const n = uniqueMats.length
    const cols = Math.ceil(Math.sqrt(n))
    const rows = Math.ceil(n / cols)
    const tileW = Math.floor(resolution / cols)
    const tileH = Math.floor(resolution / rows)
    console.log(`[atlas] ${n} mats → ${cols}×${rows} grid, tile ${tileW}×${tileH}px, resolution=${resolution}`)
    uniqueMats.forEach((m, i) => {
      const mat = m as THREE.MeshStandardMaterial
      const hasMap = !!(mat.map?.image)
      console.log(`[atlas]   tile ${i}: ${mat.name || mat.uuid.slice(0,8)} | map=${hasMap ? (mat.map!.flipY ? 'flipY=true' : 'flipY=false') : 'none'} | color=(${mat.color?.r?.toFixed(2)},${mat.color?.g?.toFixed(2)},${mat.color?.b?.toFixed(2)})`)
    })
    // 1-pixel border inside each tile prevents UV-seam bleeding when bilinear
    // filtering samples across tile boundaries at the atlas edges.
    const BORDER = 1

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

    // Pre-fill albedo canvas with opaque mid-gray so any undrawn pixel is a
    // visible diagnostic colour rather than transparent-black (rgba 0,0,0,0).
    albedoCtx.fillStyle = 'rgb(128,128,128)'
    albedoCtx.fillRect(0, 0, resolution, resolution)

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
      const x   = col * tileW + BORDER
      const y   = row * tileH + BORDER
      const w   = tileW - BORDER * 2
      const h   = tileH - BORDER * 2

      bakeAlbedoTile   (albedoCtx,   mat as THREE.MeshStandardMaterial, x, y, w, h)
      bakeOrmTile      (ormCtx,      mat as THREE.MeshStandardMaterial, x, y, w, h)
      if (bakeNormalTile(normalCtx,  mat as THREE.MeshStandardMaterial, x, y, w, h)) {
        hasNormalMap = true
      }
      if (bakeEmissiveTile(emissiveCtx, mat as THREE.MeshStandardMaterial, x, y, w, h)) {
        hasEmission = true
      }

      // Fill the 1-pixel border from the nearest inner edge pixel to prevent
      // black-seam artefacts when bilinear filtering samples out-of-tile.
      if (BORDER > 0) {
        fillBorderFromContent(albedoCtx,   col * tileW, row * tileH, tileW, tileH, BORDER)
        fillBorderFromContent(ormCtx,      col * tileW, row * tileH, tileW, tileH, BORDER)
        fillBorderFromContent(normalCtx,   col * tileW, row * tileH, tileW, tileH, BORDER)
        fillBorderFromContent(emissiveCtx, col * tileW, row * tileH, tileW, tileH, BORDER)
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

    // Derive shared advanced properties from all source materials.
    // Strategy: take the max value for additive effects (clearcoat, transmission);
    // use the most-common side value; transparency = OR of all mats.
    let maxClearcoat = 0, maxClearcoatRoughness = 0
    let maxTransmission = 0, maxIor = 1.5, maxThickness = 0
    let maxSheen = 0
    let sheenColor = new THREE.Color(1, 1, 1)
    let maxSheenRoughness = 0
    let maxIridescence = 0, maxIridescenceIOR = 1.3
    let anyTransparent = false
    let anyDoubleSide = false

    for (const mat of uniqueMats) {
      const m = mat as THREE.MeshPhysicalMaterial
      if ((m.clearcoat ?? 0) > maxClearcoat) {
        maxClearcoat = m.clearcoat ?? 0
        maxClearcoatRoughness = m.clearcoatRoughness ?? 0
      }
      if ((m.transmission ?? 0) > maxTransmission) {
        maxTransmission = m.transmission ?? 0
        maxIor = m.ior ?? 1.5
        maxThickness = m.thickness ?? 0
      }
      if ((m.sheen ?? 0) > maxSheen) {
        maxSheen = m.sheen ?? 0
        if (m.sheenColor) sheenColor = m.sheenColor.clone()
        maxSheenRoughness = m.sheenRoughness ?? 0
      }
      if ((m.iridescence ?? 0) > maxIridescence) {
        maxIridescence = m.iridescence ?? 0
        maxIridescenceIOR = m.iridescenceIOR ?? 1.3
      }
      if (m.transparent || (m.opacity ?? 1) < 1) anyTransparent = true
      if (m.side === THREE.DoubleSide || m.side === THREE.BackSide) anyDoubleSide = true
    }

    const atlasMat = new THREE.MeshPhysicalMaterial({
      // Atlas texture provides all colour — keep color=white so it is not tinted again.
      color:         new THREE.Color(1, 1, 1),
      map:           albedoTex,
      // ORM: roughness from G, metalness from B, AO from R.
      // Scalars must be 1 so the baked tile pixel values drive the full range.
      roughness:     1,
      metalness:     1,
      roughnessMap:  ormTex,
      metalnessMap:  ormTex,
      aoMap:         ormTex,              // R channel carries AO
      aoMapIntensity: 1,
      ...(normalTex   ? { normalMap: normalTex } : {}),
      ...(emissiveTex ? { emissiveMap: emissiveTex, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 1 } : {}),
      // Advanced properties derived from source materials
      ...(maxClearcoat > 0    ? { clearcoat: maxClearcoat, clearcoatRoughness: maxClearcoatRoughness } : {}),
      ...(maxTransmission > 0 ? { transmission: maxTransmission, ior: maxIor, thickness: maxThickness, transparent: true } : {}),
      ...(maxSheen > 0        ? { sheen: maxSheen, sheenColor, sheenRoughness: maxSheenRoughness } : {}),
      ...(maxIridescence > 0  ? { iridescence: maxIridescence, iridescenceIOR: maxIridescenceIOR } : {}),
      ...(anyTransparent      ? { transparent: true } : {}),
      ...(anyDoubleSide       ? { side: THREE.DoubleSide } : {}),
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
    //
    // Border inset: UV is further inset by BORDER/tileW (BORDER/tileH) on each
    // side so sampling never reaches the 1-pixel border fill region.
    // -----------------------------------------------------------------------

    // Per-tile UV scale and offset accounting for the 1-pixel border inset.
    //
    // IMPORTANT: use integer tileW / tileH (from Math.floor) — NOT float
    // resolution/cols — so the UV range never overshoots the painted canvas
    // region.  When resolution is not evenly divisible by cols (e.g. 1024/3),
    // the floating-point tile width is slightly larger than the integer width
    // used for painting.  That fractional overshoot maps UV values near 1.0
    // into undrawn canvas pixels (default rgba 0,0,0,0 = black), producing
    // solid-black strips on meshes whose UV charts reach close to u=1.
    function tileUV(tileIdx: number): { uOffset: number; vOffset: number; uScale: number; vScale: number } {
      const col = tileIdx % cols
      const row = Math.floor(tileIdx / cols)
      const uOffset = (col * tileW + BORDER) / resolution
      const vOffset = (row * tileH + BORDER) / resolution
      const uScale  = (tileW - 2 * BORDER) / resolution
      const vScale  = (tileH - 2 * BORDER) / resolution
      return { uOffset, vOffset, uScale, vScale }
    }

    return components.map((comp) => {
      if (comp.id === 'skeleton') return comp

      const geom    = comp.mesh.geometry.clone()
      const uvAttr  = geom.attributes.uv
      // Use toCompactFloat32 so InterleavedBufferAttribute (from GLTFLoader) is
      // correctly unpacked. Raw uvAttr.array on an interleaved geometry returns
      // the full stride buffer (pos+normal+uv), causing UV scrambling.
      const newUV   = uvAttr ? new Float32Array(uvAttr.count * 2) : null

      const isMultiGroup = Array.isArray(comp.mesh.material) && geom.groups.length > 0
      console.log(`[atlas] component "${comp.id}": groups=${geom.groups.length}, indexed=${!!geom.index}, matIsArray=${Array.isArray(comp.mesh.material)}, uvAttr=${uvAttr ? `count=${uvAttr.count}` : 'none'}`)

      if (newUV && uvAttr) {
        const uvArray = toCompactFloat32(uvAttr, 2)

        if (Array.isArray(comp.mesh.material) && geom.groups.length > 0 && geom.index) {
          // ----------------------------------------------------------------
          // Indexed multi-group merged mesh — remap per group using its materialIndex
          // ----------------------------------------------------------------
          newUV.set(uvArray)
          const mats     = comp.mesh.material as THREE.Material[]
          const indexArr = geom.index.array

          for (const group of geom.groups) {
            const mat = mats[group.materialIndex ?? 0]
            if (!mat) continue
            const tileIdx = matIndex.get(mat.uuid) ?? 0
            const { uOffset, vOffset, uScale, vScale } = tileUV(tileIdx)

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
        } else if (Array.isArray(comp.mesh.material) && geom.groups.length > 0 && !geom.index) {
          // ----------------------------------------------------------------
          // Non-indexed multi-group merged mesh — remap per group using
          // contiguous vertex ranges (groups use start/count as vertex indices,
          // not index-buffer offsets, when the geometry is non-indexed)
          // ----------------------------------------------------------------
          newUV.set(uvArray)
          const mats = comp.mesh.material as THREE.Material[]

          for (const group of geom.groups) {
            const mat = mats[group.materialIndex ?? 0]
            if (!mat) continue
            const tileIdx = matIndex.get(mat.uuid) ?? 0
            const { uOffset, vOffset, uScale, vScale } = tileUV(tileIdx)

            // In a non-indexed geometry, group.start and group.count refer to
            // vertex positions directly (each triangle = 3 consecutive vertices).
            const uvStart = group.start * 2
            const uvEnd   = (group.start + group.count) * 2
            for (let i = uvStart; i < uvEnd; i += 2) {
              const u = uvArray[i]     - Math.floor(uvArray[i])
              const v = uvArray[i + 1] - Math.floor(uvArray[i + 1])
              newUV[i]     = uOffset + u * uScale
              newUV[i + 1] = vOffset + v * vScale
            }
          }
        } else {
          // ----------------------------------------------------------------
          // Single-material mesh
          // ----------------------------------------------------------------
          const rawMat  = Array.isArray(comp.mesh.material) ? comp.mesh.material[0] : comp.mesh.material
          const tileIdx = matIndex.get((rawMat as THREE.Material | undefined)?.uuid ?? '') ?? 0
          const { uOffset, vOffset, uScale, vScale } = tileUV(tileIdx)

          for (let i = 0; i < uvArray.length; i += 2) {
            const u = uvArray[i]     - Math.floor(uvArray[i])
            const v = uvArray[i + 1] - Math.floor(uvArray[i + 1])
            newUV[i]     = uOffset + u * uScale
            newUV[i + 1] = vOffset + v * vScale
          }
        }

        geom.setAttribute('uv', new THREE.BufferAttribute(newUV, 2))
      }

      // -----------------------------------------------------------------------
      // Clear geometry groups: the atlas replaces the per-group material array
      // with a single atlasMat.  Groups with materialIndex > 0 would cause
      // GLTFExporter to crash looking up materials[1..N] which are undefined.
      // UVs have already been remapped per-group above, so the single atlasMat
      // samples the correct tile for every vertex — groups are no longer needed.
      // -----------------------------------------------------------------------
      geom.clearGroups()
      console.log(`[atlas] component "${comp.id}": UV remapped, groups cleared, single atlasMat applied`)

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

/** Bake albedo (baseColor) channel into a tile on the atlas canvas.
 *
 * When the material has both a texture map AND a non-white color tint,
 * we composite them: draw the texture first, then multiply each pixel by the
 * tint color.  This matches how Three.js renders: finalColor = map.rgb × color.
 */
function bakeAlbedoTile(
  ctx: CanvasRenderingContext2D,
  mat: THREE.MeshStandardMaterial,
  x: number, y: number, w: number, h: number
): void {
  const c = mat?.color ?? new THREE.Color(1, 1, 1)
  const isWhite = Math.abs(c.r - 1) < 0.001 && Math.abs(c.g - 1) < 0.001 && Math.abs(c.b - 1) < 0.001

  if (mat?.map?.image) {
    const flipY = (mat.map as THREE.Texture).flipY !== false
    if (drawTileImage(ctx, mat.map.image as CanvasImageSource, x, y, w, h, flipY)) {
      // Multiply pixel values by the color tint if not white (handles colored glTF materials).
      if (!isWhite) {
        multiplyTileByColor(ctx, x, y, w, h, c)
      }
      return
    }
  }
  // Solid colour fallback — mat.color is in linear space, canvas expects sRGB
  ctx.fillStyle = `rgb(${linearToSRGB255(c.r)},${linearToSRGB255(c.g)},${linearToSRGB255(c.b)})`
  ctx.fillRect(x, y, w, h)
}

/**
 * Bake ORM (Occlusion=R, Roughness=G, Metalness=B) channel into a tile.
 *
 * When roughnessMap === metalnessMap (standard glTF combined ORM texture) the
 * source image already carries R/G/B in the correct slots — drawImage directly.
 * When the material has separate roughness/metalness maps, composite them into
 * ORM manually.
 * Otherwise fall back to a solid-colour tile encoding scalar roughness + metalness.
 *
 * Returns true if an actual ORM *image* was written (caller uses this to set
 * atlas mat scalars to 1.0).
 */
function bakeOrmTile(
  ctx: CanvasRenderingContext2D,
  mat: THREE.MeshStandardMaterial,
  x: number, y: number, w: number, h: number
): boolean {
  const roughTex  = mat?.roughnessMap  as THREE.Texture | null | undefined
  const metalTex  = mat?.metalnessMap  as THREE.Texture | null | undefined
  const aoTex     = mat?.aoMap         as THREE.Texture | null | undefined

  // Combined ORM / metallicRoughness texture (glTF standard) — use directly.
  // The image already encodes R=AO, G=roughness, B=metalness.
  if (roughTex?.image && roughTex === metalTex) {
    const flipY = roughTex.flipY !== false
    if (drawTileImage(ctx, roughTex.image as CanvasImageSource, x, y, w, h, flipY)) return true
  }

  // Separate maps: composite into ORM by drawing each into the canvas then
  // combining channels.  The canvas API doesn't have a direct channel-swap, so
  // we draw roughness to G and metalness to B via getImageData manipulation.
  if (roughTex?.image || metalTex?.image || aoTex?.image) {
    const offscreen = document.createElement('canvas')
    offscreen.width  = w
    offscreen.height = h
    const octx = offscreen.getContext('2d')!

    // Start with R=255 (no occlusion), G=roughness solid, B=metalness solid
    const roughVal = Math.round((mat.roughness ?? 1) * 255)
    const metalVal = Math.round((mat.metalness ?? 0) * 255)

    // Draw individual channel images if available
    const tmpC = document.createElement('canvas')
    tmpC.width = w; tmpC.height = h
    const tmpCtx = tmpC.getContext('2d')!
    const outData = new Uint8ClampedArray(w * h * 4)
    // Default: AO=255, roughness scalar, metalness scalar
    for (let i = 0; i < w * h; i++) {
      outData[i * 4]     = 255      // R=AO (no occlusion)
      outData[i * 4 + 1] = roughVal // G=roughness
      outData[i * 4 + 2] = metalVal // B=metalness
      outData[i * 4 + 3] = 255
    }

    // Override with AO image R channel
    if (aoTex?.image) {
      tmpCtx.clearRect(0, 0, w, h)
      const flipY = aoTex.flipY !== false
      if (flipY) { tmpCtx.save(); tmpCtx.translate(0, h); tmpCtx.scale(1, -1) }
      tmpCtx.drawImage(aoTex.image as CanvasImageSource, 0, 0, w, h)
      if (flipY) tmpCtx.restore()
      const aoData = tmpCtx.getImageData(0, 0, w, h).data
      for (let i = 0; i < w * h; i++) outData[i * 4] = aoData[i * 4]  // R channel
    }
    // Override with roughness image G channel
    if (roughTex?.image) {
      tmpCtx.clearRect(0, 0, w, h)
      const flipY = roughTex.flipY !== false
      if (flipY) { tmpCtx.save(); tmpCtx.translate(0, h); tmpCtx.scale(1, -1) }
      tmpCtx.drawImage(roughTex.image as CanvasImageSource, 0, 0, w, h)
      if (flipY) tmpCtx.restore()
      const roughData = tmpCtx.getImageData(0, 0, w, h).data
      for (let i = 0; i < w * h; i++) outData[i * 4 + 1] = roughData[i * 4 + 1]  // G channel
    }
    // Override with metalness image B channel
    if (metalTex?.image) {
      tmpCtx.clearRect(0, 0, w, h)
      const flipY = metalTex.flipY !== false
      if (flipY) { tmpCtx.save(); tmpCtx.translate(0, h); tmpCtx.scale(1, -1) }
      tmpCtx.drawImage(metalTex.image as CanvasImageSource, 0, 0, w, h)
      if (flipY) tmpCtx.restore()
      const metalData = tmpCtx.getImageData(0, 0, w, h).data
      for (let i = 0; i < w * h; i++) outData[i * 4 + 2] = metalData[i * 4 + 2]  // B channel
    }

    octx.putImageData(new ImageData(outData, w, h), 0, 0)
    ctx.drawImage(offscreen, x, y)
    return true
  }

  // Solid ORM from scalar values: AO=1 (R=255), roughness→G, metalness→B
  const roughness = Math.round(Math.max(0, Math.min(1, mat?.roughness ?? 1)) * 255)
  const metalness = Math.round(Math.max(0, Math.min(1, mat?.metalness ?? 0)) * 255)
  ctx.fillStyle = `rgb(255,${roughness},${metalness})`
  ctx.fillRect(x, y, w, h)
  return false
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

// ---------------------------------------------------------------------------
// Additional baking helpers
// ---------------------------------------------------------------------------

/**
 * Multiply every pixel in a canvas tile region by a linear THREE.Color tint.
 *
 * The canvas stores sRGB bytes.  We convert the linear tint to sRGB scale
 * factors (0–1), then multiply each byte by that factor.
 * This matches the Three.js render equation: finalColor = map.rgb * mat.color.
 */
function multiplyTileByColor(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  linearColor: THREE.Color
): void {
  // Convert linear tint to sRGB scale factors so multiplication happens in the
  // same colour space as the canvas bytes.
  const rScale = linearToSRGB255(linearColor.r) / 255
  const gScale = linearToSRGB255(linearColor.g) / 255
  const bScale = linearToSRGB255(linearColor.b) / 255

  const imageData = ctx.getImageData(x, y, w, h)
  const d = imageData.data
  for (let i = 0; i < d.length; i += 4) {
    d[i]     = Math.round(d[i]     * rScale)
    d[i + 1] = Math.round(d[i + 1] * gScale)
    d[i + 2] = Math.round(d[i + 2] * bScale)
    // alpha unchanged
  }
  ctx.putImageData(imageData, x, y)
}

/**
 * Fill the 1-pixel border around a tile by sampling the nearest inner pixels.
 *
 * This prevents UV seam artefacts when bilinear filtering samples outside a
 * tile's inner region — instead of sampling a neighbouring tile (wrong colour)
 * or transparent/black canvas edge, it samples a stretched copy of the tile's
 * own edge row/column.
 *
 * ox,oy = tile origin (top-left corner in the full atlas canvas)
 * tw,th = full tile size including the border
 * b     = border width in pixels (typically 1)
 */
function fillBorderFromContent(
  ctx: CanvasRenderingContext2D,
  ox: number, oy: number, tw: number, th: number,
  b: number
): void {
  // Inner region (excluding border)
  const ix = ox + b
  const iy = oy + b
  const iw = tw - b * 2
  const ih = th - b * 2
  if (iw <= 0 || ih <= 0) return

  // Top border row — copy from inner top row
  const topRow = ctx.getImageData(ix, iy, iw, 1)
  for (let row = 0; row < b; row++) {
    ctx.putImageData(topRow, ix, oy + row)
  }
  // Bottom border row — copy from inner bottom row
  const botRow = ctx.getImageData(ix, iy + ih - 1, iw, 1)
  for (let row = 0; row < b; row++) {
    ctx.putImageData(botRow, ix, oy + th - b + row)
  }
  // Left border column — copy from inner left column
  const leftCol = ctx.getImageData(ix, iy, 1, ih)
  for (let col = 0; col < b; col++) {
    ctx.putImageData(leftCol, ox + col, iy)
  }
  // Right border column — copy from inner right column
  const rightCol = ctx.getImageData(ix + iw - 1, iy, 1, ih)
  for (let col = 0; col < b; col++) {
    ctx.putImageData(rightCol, ox + tw - b + col, iy)
  }
  // Corners: copy a single corner pixel to each corner square
  const tl = ctx.getImageData(ix,          iy,          1, 1)
  const tr = ctx.getImageData(ix + iw - 1, iy,          1, 1)
  const bl = ctx.getImageData(ix,          iy + ih - 1, 1, 1)
  const br = ctx.getImageData(ix + iw - 1, iy + ih - 1, 1, 1)
  for (let r = 0; r < b; r++) {
    for (let c = 0; c < b; c++) {
      ctx.putImageData(tl, ox          + c, oy          + r)
      ctx.putImageData(tr, ox + tw - b + c, oy          + r)
      ctx.putImageData(bl, ox          + c, oy + th - b + r)
      ctx.putImageData(br, ox + tw - b + c, oy + th - b + r)
    }
  }
}
