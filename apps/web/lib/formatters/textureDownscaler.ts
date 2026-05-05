/**
 * Texture Downscaler Formatter
 *
 * When texture atlasing is DISABLED, individual bit meshes keep their original
 * textures. This formatter caps every texture on every mesh to the resolution
 * specified in `processing.atlasing.resolution`, downscaling via an offscreen
 * canvas when the source image exceeds the cap.
 *
 * This is the mechanism that enforces the free-tier 512px texture limit when
 * atlasing is off (e.g. default VRChat PC / Quest targets).
 *
 * When atlasing IS enabled the atlas formatter already respects the resolution
 * cap, so this formatter is a no-op in that case.
 */

import * as THREE from 'three'
import type { ComponentFormatter, ExportComponent, FormatterContext } from '../exportFormatter'

function downscaleTexture(tex: THREE.Texture, maxSize: number): THREE.Texture {
  const img = tex.image as (HTMLImageElement | HTMLCanvasElement | ImageBitmap | null | undefined)
  if (!img) return tex

  const srcW: number = (img as HTMLImageElement).naturalWidth ?? (img as HTMLCanvasElement).width ?? 0
  const srcH: number = (img as HTMLImageElement).naturalHeight ?? (img as HTMLCanvasElement).height ?? 0
  if (srcW <= maxSize && srcH <= maxSize) return tex

  const scale = maxSize / Math.max(srcW, srcH)
  const dstW = Math.round(srcW * scale)
  const dstH = Math.round(srcH * scale)

  const canvas = document.createElement('canvas')
  canvas.width = dstW
  canvas.height = dstH
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img as CanvasImageSource, 0, 0, dstW, dstH)

  const newTex = new THREE.CanvasTexture(canvas)
  newTex.colorSpace = tex.colorSpace
  newTex.flipY = tex.flipY
  newTex.wrapS = tex.wrapS
  newTex.wrapT = tex.wrapT
  newTex.minFilter = tex.minFilter
  newTex.magFilter = tex.magFilter
  newTex.needsUpdate = true
  return newTex
}

function downscaleMaterialTextures(mat: THREE.Material, maxSize: number): void {
  const m = mat as THREE.MeshStandardMaterial
  const keys: (keyof THREE.MeshStandardMaterial)[] = [
    'map', 'normalMap', 'roughnessMap', 'metalnessMap',
    'aoMap', 'emissiveMap', 'lightMap',
  ]
  for (const key of keys) {
    const tex = m[key] as THREE.Texture | null
    if (!tex) continue
    const scaled = downscaleTexture(tex, maxSize)
    if (scaled !== tex) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(m as any)[key] = scaled
      m.needsUpdate = true
    }
  }
}

export const textureDownscaler: ComponentFormatter = {
  name: 'textureDownscaler',
  description: 'Downscales per-mesh textures to the atlas resolution cap when atlasing is disabled.',

  apply(component) {
    return component
  },

  applyAll(components: ExportComponent[], context: FormatterContext): ExportComponent[] {
    // When atlasing is on, the atlas formatter already handles resolution — skip.
    if (context.processing.atlasing.enabled) return components

    const maxSize = context.processing.atlasing.resolution

    for (const comp of components) {
      if (comp.id === 'skeleton') continue
      const mats = Array.isArray(comp.mesh.material)
        ? comp.mesh.material
        : [comp.mesh.material]
      for (const mat of mats) {
        if (mat) downscaleMaterialTextures(mat, maxSize)
      }
    }

    return components
  },
}
