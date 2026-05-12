/**
 * Thumbnail Generator - Create thumbnails for avatar collection
 * 
 * Captures viewport canvas as thumbnail image
 */
import { type MaterialChannels } from './materialTypes'

/**
 * Generate thumbnail from Three.js canvas
 * 
 * @param canvas - Three.js renderer canvas element
 * @param options - Thumbnail options
 * @returns Base64 encoded data URL or null on error
 */
export async function generateThumbnail(
  canvas: HTMLCanvasElement,
  options: {
    width?: number
    height?: number
    quality?: number // 0-1 for JPEG quality
    format?: 'image/png' | 'image/jpeg' | 'image/webp'
  } = {}
): Promise<string | null> {
  const {
    width = 320,
    height = 320,
    quality = 0.85,
    format = 'image/png'
  } = options
  
  try {
    // Create offscreen canvas for resizing
    const offscreen = document.createElement('canvas')
    offscreen.width = width
    offscreen.height = height
    
    const ctx = offscreen.getContext('2d')
    if (!ctx) {
      console.error('Failed to get 2D context for thumbnail generation')
      return null
    }
    
    // Use transparent background (alpha:true in renderer needed for this to work)
    ctx.clearRect(0, 0, width, height)
    
    // Draw scaled canvas content
    ctx.drawImage(canvas, 0, 0, width, height)
    
    // Convert to data URL — PNG preserves alpha, WebP is smaller with alpha
    const dataUrl = offscreen.toDataURL(format, quality)
    
    return dataUrl
  } catch (error) {
    console.error('Failed to generate thumbnail:', error)
    return null
  }
}

/**
 * Generate a high-quality square thumbnail by rendering the avatar
 * in a mini offscreen Three.js scene with a proper light rig.
 * 
 * Falls back to viewport capture if Three.js scene creation fails.
 * 
 * @param options - Thumbnail options
 * @returns Base64 encoded data URL (PNG with alpha) or null
 */
export async function generateAvatarThumbnail(
  options: {
    size?: number
    format?: 'image/png' | 'image/webp'
    quality?: number
  } = {}
): Promise<string | null> {
  const { size = 400, format = 'image/png', quality = 0.9 } = options

  try {
    // Find the main viewport canvas
    const srcCanvas = document.querySelector('canvas') as HTMLCanvasElement | null
    if (!srcCanvas) {
      console.error('No canvas found in viewport')
      return null
    }

    // Center-crop the existing canvas to a square, then scale to `size`.
    const offscreen = document.createElement('canvas')
    offscreen.width = size
    offscreen.height = size
    const ctx = offscreen.getContext('2d')!

    // Clear to transparent
    ctx.clearRect(0, 0, size, size)

    const srcW = srcCanvas.width
    const srcH = srcCanvas.height

    // Center-crop to the smaller dimension
    const cropSize = Math.min(srcW, srcH)
    const cropX = (srcW - cropSize) / 2
    const cropY = (srcH - cropSize) / 2

    // Draw the center square
    ctx.drawImage(
      srcCanvas,
      cropX, cropY, cropSize, cropSize,  // source rect (square crop)
      0, 0, size, size                    // dest rect (fill canvas)
    )

    // Make the near-white viewport background transparent.
    // The viewport background is #e8eef8 ≈ rgb(232,238,248).
    const imageData = ctx.getImageData(0, 0, size, size)
    const data = imageData.data
    const bgR = 232, bgG = 238, bgB = 248
    const tolerance = 30 // per-channel tolerance

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2]
      if (
        Math.abs(r - bgR) < tolerance &&
        Math.abs(g - bgG) < tolerance &&
        Math.abs(b - bgB) < tolerance
      ) {
        data[i + 3] = 0 // make transparent
      }
    }
    ctx.putImageData(imageData, 0, 0)

    return offscreen.toDataURL(format, quality)
  } catch (error) {
    console.error('Failed to generate avatar thumbnail:', error)
    // Fallback to plain viewport capture
    return generateThumbnailFromViewport({ format, quality })
  }
}

/**
 * Generate thumbnail from current viewport
 * 
 * Finds the Three.js canvas in the DOM and generates thumbnail
 * 
 * @param options - Thumbnail options
 * @returns Base64 encoded data URL or null on error
 */
export async function generateThumbnailFromViewport(
  options?: {
    width?: number
    height?: number
    quality?: number
    format?: 'image/png' | 'image/jpeg' | 'image/webp'
  }
): Promise<string | null> {
  try {
    // Find Three.js canvas (it's the only canvas in the viewport)
    const canvas = document.querySelector('canvas')
    
    if (!canvas) {
      console.error('No canvas found in viewport')
      return null
    }
    
    return await generateThumbnail(canvas, {
      width: options?.width ?? 400,
      height: options?.height ?? 400,
      quality: options?.quality ?? 0.85,
      format: options?.format ?? 'image/png',
    })
  } catch (error) {
    console.error('Failed to generate thumbnail from viewport:', error)
    return null
  }
}

/**
 * Validate thumbnail data URL
 * 
 * @param dataUrl - Data URL to validate
 * @returns True if valid thumbnail
 */
export function isValidThumbnail(dataUrl: string): boolean {
  if (!dataUrl) return false
  
  // Check if it's a data URL
  if (!dataUrl.startsWith('data:image/')) {
    return false
  }
  
  // Check size (should be reasonable, e.g., < 500KB)
  const sizeInBytes = dataUrl.length * 0.75 // Base64 encoding overhead
  const maxSize = 500 * 1024 // 500KB
  
  if (sizeInBytes > maxSize) {
    console.warn(`Thumbnail too large: ${(sizeInBytes / 1024).toFixed(1)}KB`)
    return false
  }
  
  return true
}

/**
 * Get thumbnail display size
 * 
 * Returns actual image dimensions from data URL
 * 
 * @param dataUrl - Thumbnail data URL
 * @returns Promise with width and height
 */
export async function getThumbnailSize(dataUrl: string): Promise<{
  width: number
  height: number
} | null> {
  return new Promise((resolve) => {
    const img = new Image()
    
    img.onload = () => {
      resolve({
        width: img.width,
        height: img.height
      })
    }
    
    img.onerror = () => {
      resolve(null)
    }
    
    img.src = dataUrl
  })
}

/**
 * Compress thumbnail if it exceeds size limit
 * 
 * Reduces quality or dimensions to meet size constraints
 * 
 * @param dataUrl - Thumbnail data URL
 * @param maxSizeBytes - Maximum size in bytes
 * @returns Compressed data URL or original if under limit
 */
export async function compressThumbnail(
  dataUrl: string,
  maxSizeBytes: number = 200 * 1024 // 200KB default
): Promise<string> {
  // Check current size
  const currentSize = dataUrl.length * 0.75
  
  if (currentSize <= maxSizeBytes) {
    return dataUrl
  }
  
  // Need to compress
  // Load image
  const img = new Image()
  
  return new Promise((resolve) => {
    img.onload = async () => {
      // Try reducing quality first
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(dataUrl) // Return original on error
        return
      }
      
      ctx.fillStyle = '#1a1a1a'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0)
      
      // Try lower quality
      const quality = 0.6
      let compressed = canvas.toDataURL('image/jpeg', quality)
      
      // If still too large, reduce dimensions
      if (compressed.length * 0.75 > maxSizeBytes) {
        const scale = Math.sqrt(maxSizeBytes / (compressed.length * 0.75))
        canvas.width = Math.floor(img.width * scale)
        canvas.height = Math.floor(img.height * scale)
        
        ctx.fillStyle = '#1a1a1a'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        
        compressed = canvas.toDataURL('image/jpeg', quality)
      }
      
      resolve(compressed)
    }
    
    img.onerror = () => {
      resolve(dataUrl) // Return original on error
    }
    
    img.src = dataUrl
  })
}

/**
 * Generate placeholder thumbnail
 * 
 * Creates a simple placeholder image with avatar name
 * 
 * @param avatarName - Avatar name to display
 * @returns Data URL for placeholder
 */
export function generatePlaceholderThumbnail(avatarName: string): string {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 240
  
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return ''
  }
  
  // Background
  ctx.fillStyle = '#1a1a1a'
  ctx.fillRect(0, 0, 320, 240)
  
  // Border
  ctx.strokeStyle = '#333333'
  ctx.lineWidth = 2
  ctx.strokeRect(1, 1, 318, 238)
  
  // Text
  ctx.fillStyle = '#666666'
  ctx.font = '16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  
  // Truncate name if too long
  const maxLength = 20
  const displayName = avatarName.length > maxLength
    ? avatarName.substring(0, maxLength) + '...'
    : avatarName
  
  ctx.fillText(displayName, 160, 120)
  
  return canvas.toDataURL('image/png')
}

/**
 * Generate a composite thumbnail for a bit collection.
 *
 * When bits include full positioning data (jointId + transform), renders a
 * proper 3D scene: the skeleton in T-pose with each bit parented to its bone —
 * same transparent background and three-point light rig as single-bit thumbnails.
 *
 * Falls back to a 2D mosaic of catalog thumbnail images when positioning data
 * is absent (e.g. test items that only carry bitId).
 *
 * @param bits    - Bit instances; jointId and transform are optional
 * @param options - Canvas dimensions; default 320×180 (16:9)
 */
export async function generateCollectionThumbnail(
  bits: Array<{
    bitId: string
    jointId?: string
    transform?: { position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number] }
    material?: MaterialChannels
  }>,
  options: { width?: number; height?: number } = {}
): Promise<string | null> {
  if (bits.length === 0) return null

  // Use 3D render when at least one bit has full positioning data
  const positioned = bits.filter(
    (b): b is { bitId: string; jointId: string; transform: { position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number] }; material?: MaterialChannels } =>
      Boolean(b.jointId && b.transform)
  )

  if (positioned.length > 0) {
    const result = await _generateCollection3D(positioned, options)
    if (result) return result
    // Fallthrough — try mosaic if 3D render fails
  }

  return _generateCollectionMosaic(bits, options)
}

/**
 * 3D collection thumbnail: loads the skeleton, parents each bit to its bone
 * (exactly as TransformableBit does in the editor — local transform in bone
 * space), then renders with the same transparent background and three-point
 * light rig as the single-bit generator.
 *
 * Why bone-parenting instead of explicit world-position math:
 * The stored transform is the LOCAL transform in bone-space (computed via
 * boneWorldMatrixInverse * desiredWorldMatrix in TransformableBit.tsx).
 * Applying it with Three.js bone-parenting is the only correct reconstruction
 * because the Armature has scale=0.01 and rotation=90°X which must be in the
 * parent chain for the local values to resolve correctly.
 */
async function _generateCollection3D(
  bits: Array<{ bitId: string; jointId: string; transform: { position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number] }; material?: MaterialChannels }>,
  options: { width?: number; height?: number }
): Promise<string | null> {
  const { width = 320, height = 180 } = options
  if (typeof window === 'undefined') return null

  try {
    const THREE = await import('three')
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
    const { getBit } = await import('./bitCatalog')

    const parseGLB = (url: string): Promise<any> =>
      new Promise((resolve, reject) => {
        fetch(url)
          .then(r => { if (!r.ok) throw new Error(`Fetch failed ${url}: ${r.status}`); return r.arrayBuffer() })
          .then(buf => new GLTFLoader().parse(buf, '', resolve, reject))
          .catch(reject)
      })

    // ── Step 1: Load skeleton; build bone-name → Object3D map ────────────────
    const skelGLTF = await parseGLB('/models/skeleton/mixamo_skel.glb')
    const skelScene = skelGLTF.scene

    // GLTFLoader r152+ sets matrixWorldAutoUpdate=false; force all nodes live
    skelScene.traverse((n: any) => { n.matrixWorldAutoUpdate = true })
    // Hide all skeleton meshes so only bit geometry is rendered
    skelScene.traverse((child: any) => {
      if (child.isMesh || child.isSkinnedMesh) child.visible = false
    })
    skelScene.updateMatrixWorld(true)

    const boneMap = new Map<string, any>()
    skelScene.traverse((node: any) => { boneMap.set(node.name, node) })

    // ── Step 2: Load each bit GLB — parent to bone with stored local transform ──
    const bitGroups: any[] = []
    for (const bit of bits) {
      const def = getBit(bit.bitId)
      if (!def?.modelPath) continue
      try {
        const bitGLTF = await parseGLB(def.modelPath)
        const group = new THREE.Group()
        // Apply the stored LOCAL transform (bone-relative, matches TransformableBit.tsx)
        group.position.set(...bit.transform.position)
        group.rotation.set(...bit.transform.rotation)
        group.scale.set(...bit.transform.scale)
        // Force auto-update on all loaded GLB nodes before reparenting
        bitGLTF.scene.traverse((n: any) => { n.matrixWorldAutoUpdate = true })
        ;(bitGLTF.scene.children as any[]).slice().forEach((child: any) => group.add(child))

        // ── Apply material override (mirrors BitModel.tsx logic) ───────────────
        if (bit.material) {
          const ch = bit.material
          const isDefault =
            ch.presetId === 'default' &&
            !ch.albedo?.map && !ch.roughness?.map && !ch.metalness?.map
          const effectiveMaterial = isDefault ? (def?.defaultMaterial ?? ch) : ch
          const isEffectiveDefault =
            !effectiveMaterial ||
            (effectiveMaterial.presetId === 'default' &&
              !effectiveMaterial.albedo?.map &&
              !effectiveMaterial.roughness?.map &&
              !effectiveMaterial.metalness?.map)

          if (!isEffectiveDefault) {
            const { getTexture } = await import('./proceduralTextures')
            const m = effectiveMaterial
            group.traverse((node: any) => {
              if (!node.isMesh) return
              node.material = new THREE.MeshPhysicalMaterial({
                color: new THREE.Color(...(m.albedo?.color ?? [1, 1, 1])),
                map: m.albedo?.map ? getTexture(m.albedo.map, THREE.SRGBColorSpace) : null,
                roughness: m.roughness?.value ?? 0.5,
                roughnessMap: m.roughness?.map ? getTexture(m.roughness.map, THREE.NoColorSpace) : null,
                metalness: m.metalness?.value ?? 0.0,
                metalnessMap: m.metalness?.map ? getTexture(m.metalness.map, THREE.NoColorSpace) : null,
                ...(m.normal?.map ? {
                  normalMap: getTexture(m.normal.map, THREE.NoColorSpace),
                  normalScale: new THREE.Vector2(m.normal.scale ?? 1, m.normal.scale ?? 1),
                } : {}),
                aoMapIntensity: m.ao?.intensity ?? 1,
                ...(m.ao?.map ? { aoMap: getTexture(m.ao.map, THREE.NoColorSpace) } : {}),
                emissive: new THREE.Color(...(m.emission?.color ?? [1, 1, 1])),
                emissiveIntensity: m.emission?.intensity ?? 0,
                ...(m.emission?.map ? { emissiveMap: getTexture(m.emission.map, THREE.SRGBColorSpace) } : {}),
                clearcoat: m.clearcoat?.value ?? 0,
                clearcoatRoughness: m.clearcoat?.roughness ?? 0,
                transmission: m.transmission?.value ?? 0,
                ior: m.transmission?.ior ?? 1.5,
                thickness: m.transmission?.thickness ?? 0,
                ...(m.transmission?.value ? { transparent: true } : {}),
                sheen: m.sheen ? 1 : 0,
                ...(m.sheen ? {
                  sheenColor: new THREE.Color(...m.sheen.color),
                  sheenRoughness: m.sheen.roughness,
                } : {}),
                iridescence: m.iridescence?.value ?? 0,
                iridescenceIOR: m.iridescence?.ior ?? 1.3,
              })
            })
          }
        }

        // Parent to bone (falls back to skelScene root so it still appears)
        const boneObj = boneMap.get(bit.jointId) ?? skelScene
        boneObj.add(group)
        bitGroups.push(group)
      } catch (e) {
        console.warn(`[generateCollectionThumbnail] skipping bit ${bit.bitId}:`, e)
      }
    }

    if (bitGroups.length === 0) return null

    // ── Step 3: Recompute all matrices with force=true after parenting ────────
    skelScene.updateMatrixWorld(true)

    // ── Step 4: Bounding box — explicit geometry traversal (more reliable than
    //            Box3.expandByObject in Three.js r152+ with matrixWorldAutoUpdate) ──
    const box = new THREE.Box3()
    for (const g of bitGroups) {
      g.traverse((node: any) => {
        if (!node.isMesh || !node.geometry) return
        node.geometry.computeBoundingBox()
        if (!node.geometry.boundingBox || node.geometry.boundingBox.isEmpty()) return
        box.union(node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld))
      })
    }
    if (box.isEmpty()) return null

    // ── Step 5: Renderer ──────────────────────────────────────────────────────
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(2)
    renderer.setClearColor(0x000000, 0)
    // Match R3F Canvas defaults so thumbnails look identical to the editor
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.0
    renderer.outputColorSpace = THREE.SRGBColorSpace

    // ── Step 6: Camera (same bounding-box fill as single-bit generator) ───────
    const fovYDeg = 45
    const aspect  = width / height
    const camera  = new THREE.PerspectiveCamera(fovYDeg, aspect, 0.01, 1000)

    const center   = new THREE.Vector3()
    box.getCenter(center)
    const viewDir  = new THREE.Vector3(1, 0.75, 1).normalize()
    const worldUp  = new THREE.Vector3(0, 1, 0)
    const camRight = new THREE.Vector3().crossVectors(viewDir, worldUp).normalize()
    const camUp    = new THREE.Vector3().crossVectors(camRight, viewDir).normalize()
    const halfH    = Math.tan((fovYDeg * Math.PI) / 180 / 2)
    const halfW    = halfH * aspect

    let D = 0
    const { min: bmin, max: bmax } = box
    for (const x of [bmin.x, bmax.x]) {
      for (const y of [bmin.y, bmax.y]) {
        for (const z of [bmin.z, bmax.z]) {
          const rel = new THREE.Vector3(x - center.x, y - center.y, z - center.z)
          D = Math.max(D, rel.dot(viewDir) + Math.abs(rel.dot(camRight)) / halfW)
          D = Math.max(D, rel.dot(viewDir) + Math.abs(rel.dot(camUp))    / halfH)
        }
      }
    }
    D *= 1.005

    camera.position.copy(center).addScaledVector(viewDir, D)
    camera.lookAt(center)
    camera.near = D * 0.01
    camera.far  = D * 10
    camera.updateProjectionMatrix()

    // ── Step 7: Lighting — matches the editor's light rig + Environment city ──
    // IBL environment (RoomEnvironment ≈ three.js built-in neutral studio fill)
    const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js')
    const pmremGenerator = new THREE.PMREMGenerator(renderer)
    skelScene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture
    pmremGenerator.dispose()

    const keyLight  = new THREE.DirectionalLight(0xfff5e0, 0.8)
    keyLight.position.set(5, 8, 6)
    skelScene.add(keyLight)

    const fillLight = new THREE.DirectionalLight(0xd0e8ff, 0.3)
    fillLight.position.set(-6, 4, 3)
    skelScene.add(fillLight)

    skelScene.add(new THREE.AmbientLight(0xffffff, 0.5))

    renderer.render(skelScene, camera)
    const dataUrl = renderer.domElement.toDataURL('image/png')
    renderer.dispose()
    return dataUrl
  } catch (error) {
    console.error('[generateCollectionThumbnail] 3D render failed:', error)
    return null
  }
}

/**
 * 2D mosaic fallback: grid of bit catalog thumbnail images.
 * Used when bits have no positioning data (jointId / transform missing).
 */
async function _generateCollectionMosaic(
  bits: Array<{ bitId: string }>,
  options: { width?: number; height?: number }
): Promise<string | null> {
  const { width = 320, height = 180 } = options
  const n = bits.length
  if (n === 0) return null

  const cols  = Math.max(1, Math.ceil(Math.sqrt(n * (width / height))))
  const rows  = Math.ceil(n / cols)
  const cellW = Math.floor(width / cols)
  const cellH = Math.floor(height / rows)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = '#1e2235'
  ctx.fillRect(0, 0, width, height)

  const loadImage = (src: string): Promise<HTMLImageElement | null> =>
    new Promise(resolve => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      let done = false
      const finish = (result: HTMLImageElement | null) => {
        if (!done) { done = true; clearTimeout(timer); resolve(result) }
      }
      const timer = setTimeout(() => finish(null), 5000)
      img.onload  = () => finish(img)
      img.onerror = () => finish(null)
      img.src = src
    })

  const { getBit } = await import('./bitCatalog')

  const images = await Promise.all(
    bits.map(({ bitId }) => {
      const def = getBit(bitId)
      return def?.thumbnailPath ? loadImage(def.thumbnailPath) : Promise.resolve(null)
    })
  )

  for (let idx = 0; idx < n; idx++) {
    const rowIdx = Math.floor(idx / cols)
    const col    = idx % cols

    const bitsInThisRow = rowIdx === rows - 1 ? n - rowIdx * cols : cols
    const xOffset = Math.floor(((cols - bitsInThisRow) * cellW) / 2)

    const x = xOffset + col * cellW
    const y = rowIdx * cellH

    ctx.fillStyle = '#252a3a'
    ctx.fillRect(x + 1, y + 1, cellW - 2, cellH - 2)

    const img = images[idx]
    if (img) {
      const pad = 4
      const scale = Math.min(
        (cellW - pad * 2) / img.naturalWidth,
        (cellH - pad * 2) / img.naturalHeight
      )
      const drawW = img.naturalWidth  * scale
      const drawH = img.naturalHeight * scale
      ctx.drawImage(img, x + (cellW - drawW) / 2, y + (cellH - drawH) / 2, drawW, drawH)
    } else {
      ctx.fillStyle = '#3a4060'
      ctx.beginPath()
      ctx.arc(x + cellW / 2, y + cellH / 2, Math.min(cellW, cellH) * 0.28, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  try {
    return canvas.toDataURL('image/jpeg', 0.88)
  } catch {
    return null
  }
}
