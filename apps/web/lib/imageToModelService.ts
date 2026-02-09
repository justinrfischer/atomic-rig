/**
 * Image-to-3D Model Service
 * 
 * Client-side API wrapper for the image-to-3D generation pipeline.
 * Used by UI components to trigger generation, check status, and manage history.
 */

export interface GenerationJob {
  id: string
  status: 'pending' | 'processing' | 'completed' | 'failed'
  progress: number
  quality: 'fast' | 'balanced' | 'high'
  modelName?: string
  modelUrl?: string
  thumbnailUrl?: string
  stats?: {
    polygons: number
    vertices: number
    textureSize: number
    decimated?: boolean
  }
  errorMessage?: string
  createdAt: string
  completedAt?: string
}

export interface GenerateOptions {
  image: File
  quality?: 'fast' | 'balanced' | 'high'
}

/**
 * Start a new image-to-3D generation job
 */
export async function startGeneration(options: GenerateOptions): Promise<{
  success: boolean
  jobId?: string
  error?: string
}> {
  const formData = new FormData()
  formData.append('image', options.image)
  formData.append('quality', options.quality || 'balanced')
  formData.append('detectionMode', 'auto-detect')

  try {
    const response = await fetch('/api/generate-3d', {
      method: 'POST',
      body: formData,
    })

    const data = await response.json()

    if (!response.ok) {
      return {
        success: false,
        error: data.error || `Generation failed (${response.status})`,
      }
    }

    return {
      success: true,
      jobId: data.jobId,
    }
  } catch (err) {
    console.error('[imageToModelService] startGeneration error:', err)
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error',
    }
  }
}

/**
 * Fetch the user's generation history
 */
export async function fetchGenerationHistory(options?: {
  limit?: number
  offset?: number
}): Promise<{
  success: boolean
  jobs?: GenerationJob[]
  total?: number
  error?: string
}> {
  try {
    const params = new URLSearchParams()
    if (options?.limit) params.set('limit', String(options.limit))
    if (options?.offset) params.set('offset', String(options.offset))

    const response = await fetch(`/api/generation-history?${params.toString()}`)
    const data = await response.json()

    if (!response.ok) {
      return { success: false, error: data.error || 'Failed to fetch history' }
    }

    return {
      success: true,
      jobs: data.jobs,
      total: data.total,
    }
  } catch (err) {
    console.error('[imageToModelService] fetchHistory error:', err)
    return { success: false, error: 'Network error' }
  }
}

/**
 * Create a Stripe checkout session for purchasing credits
 */
export async function purchaseCredits(packId: string): Promise<{
  success: boolean
  checkoutUrl?: string
  error?: string
}> {
  try {
    const response = await fetch('/api/purchase-credits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packId }),
    })

    const data = await response.json()

    if (!response.ok) {
      return { success: false, error: data.error || 'Purchase failed' }
    }

    return {
      success: true,
      checkoutUrl: data.checkoutUrl,
    }
  } catch (err) {
    console.error('[imageToModelService] purchaseCredits error:', err)
    return { success: false, error: 'Network error' }
  }
}

/**
 * Request free trial credits
 */
export async function claimFreeTrial(): Promise<{
  success: boolean
  creditsGranted?: number
  error?: string
}> {
  try {
    const response = await fetch('/api/user-credits/free-trial', {
      method: 'POST',
    })

    const data = await response.json()

    if (!response.ok) {
      return { success: false, error: data.error || 'Failed to claim trial' }
    }

    return {
      success: true,
      creditsGranted: data.creditsGranted,
    }
  } catch (err) {
    console.error('[imageToModelService] claimFreeTrial error:', err)
    return { success: false, error: 'Network error' }
  }
}

/**
 * Add a generated model to the user's bit library
 */
export async function addGeneratedBitToLibrary(jobId: string, name: string): Promise<{
  success: boolean
  bitId?: string
  error?: string
}> {
  try {
    const response = await fetch('/api/generate-3d/save-bit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, name }),
    })

    const data = await response.json()

    if (!response.ok) {
      return { success: false, error: data.error || 'Failed to save bit' }
    }

    return {
      success: true,
      bitId: data.bitId,
    }
  } catch (err) {
    console.error('[imageToModelService] addGeneratedBitToLibrary error:', err)
    return { success: false, error: 'Network error' }
  }
}
