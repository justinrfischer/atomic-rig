/**
 * Thumbnail Generator - Create thumbnails for avatar collection
 * 
 * Captures viewport canvas as thumbnail image
 */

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
