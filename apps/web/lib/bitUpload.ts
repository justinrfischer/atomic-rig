/**
 * Bit Upload Library
 * 
 * Handles file validation, model analysis, thumbnail generation,
 * and upload to Supabase storage + database.
 * 
 * NOTE: This file uses Three.js which requires browser APIs.
 * Only call analyzeModel and generateThumbnail from client components.
 */

import { supabase } from './supabase'

// Dynamic imports for Three.js (client-only)
const loadThree = async () => {
  if (typeof window === 'undefined') {
    throw new Error('Three.js functions can only be called in the browser')
  }
  const THREE = await import('three')
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
  return { THREE, GLTFLoader }
}

// ============================================
// Type Definitions
// ============================================

export interface ModelAnalysis {
  boundingBox: {
    x: number
    y: number
    z: number
  }
  vertexCount: number
}

export interface BitMetadata {
  name: string
  description?: string
  category: string
  tags: string[]
  preferredJointTypes: string[]
}

export interface UploadResult {
  success: boolean
  bitId?: string
  error?: string
}

// ============================================
// File Validation
// ============================================

export function validateFile(file: File): { valid: boolean; error?: string } {
  // Check file extension
  const extension = file.name.toLowerCase().split('.').pop()
  if (extension !== 'glb') {
    return {
      valid: false,
      error: 'Only .glb files are supported. Please convert your model to GLB format.'
    }
  }
  
  // Check file size (10MB max)
  const maxSize = 10 * 1024 * 1024 // 10MB in bytes
  if (file.size > maxSize) {
    const sizeMB = (file.size / (1024 * 1024)).toFixed(2)
    return {
      valid: false,
      error: `File size (${sizeMB} MB) exceeds maximum allowed size (10 MB).`
    }
  }
  
  return { valid: true }
}

// ============================================
// Model Analysis
// ============================================

export async function analyzeModel(fileBuffer: ArrayBuffer): Promise<ModelAnalysis> {
  // Load Three.js dynamically (client-only)
  const { THREE, GLTFLoader } = await loadThree()
  
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader()
    
    // Load the model from buffer
    loader.parse(
      fileBuffer,
      '',
      (gltf) => {
        try {
          const scene = gltf.scene
          
          // Calculate bounding box
          const box = new THREE.Box3().setFromObject(scene)
          const size = new THREE.Vector3()
          box.getSize(size)
          
          // Count vertices
          let vertexCount = 0
          scene.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              const geometry = child.geometry
              if (geometry.attributes.position) {
                vertexCount += geometry.attributes.position.count
              }
            }
          })
          
          resolve({
            boundingBox: {
              x: size.x,
              y: size.y,
              z: size.z
            },
            vertexCount
          })
        } catch (error) {
          reject(new Error(`Failed to analyze model: ${error instanceof Error ? error.message : 'Unknown error'}`))
        }
      },
      (error) => {
        reject(new Error(`Failed to load model: ${error instanceof Error ? error.message : 'Parse error'}`))
      }
    )
  })
}

// ============================================
// Thumbnail Generation
// ============================================

export async function generateThumbnail(fileBuffer: ArrayBuffer): Promise<Blob> {
  // Load Three.js dynamically (client-only)
  const { THREE, GLTFLoader } = await loadThree()
  
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader()
    
    loader.parse(
      fileBuffer,
      '',
      async (gltf) => {
        try {
          const scene = gltf.scene
          
          // Create offscreen renderer with doubled resolution
          const width = 640  // Doubled from 320
          const height = 480 // Doubled from 240
          const renderer = new THREE.WebGLRenderer({ 
            antialias: true, 
            alpha: true,
            preserveDrawingBuffer: true
          })
          renderer.setSize(width, height)
          renderer.setClearColor(0x1a1a1a, 1) // Dark gray background
          
          // Create camera
          const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000)
          
          // Calculate bounding box and center camera on model
          const box = new THREE.Box3().setFromObject(scene)
          const center = new THREE.Vector3()
          const size = new THREE.Vector3()
          box.getCenter(center)
          box.getSize(size)
          
          // Position camera to maximize object size (tighter framing)
          // Calculate distance to fill ~90% of viewport
          const maxDim = Math.max(size.x, size.y, size.z)
          const fov = camera.fov * (Math.PI / 180)
          const cameraDistance = Math.abs(maxDim / Math.tan(fov / 2)) * 0.75 // Reduced from 1.1 to 0.75 for tighter framing
          
          camera.position.set(
            center.x + cameraDistance * 0.7,
            center.y + cameraDistance * 0.5,
            center.z + cameraDistance * 0.7
          )
          camera.lookAt(center)
          
          // Add lighting
          const ambientLight = new THREE.AmbientLight(0xffffff, 0.6)
          scene.add(ambientLight)
          
          const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8)
          directionalLight.position.set(5, 10, 7.5)
          scene.add(directionalLight)
          
          // Render
          renderer.render(scene, camera)
          
          // Convert canvas to blob
          const canvas = renderer.domElement
          canvas.toBlob(
            (blob) => {
              // Cleanup
              renderer.dispose()
              
              if (blob) {
                resolve(blob)
              } else {
                reject(new Error('Failed to generate thumbnail blob'))
              }
            },
            'image/jpeg',
            0.8
          )
        } catch (error) {
          reject(new Error(`Failed to generate thumbnail: ${error instanceof Error ? error.message : 'Unknown error'}`))
        }
      },
      (error) => {
        reject(new Error(`Failed to load model for thumbnail: ${error instanceof Error ? error.message : 'Parse error'}`))
      }
    )
  })
}

// ============================================
// Upload to Supabase
// ============================================

export async function uploadToSupabase(
  file: File,
  metadata: BitMetadata,
  userId: string
): Promise<UploadResult> {
  try {
    // Read file as ArrayBuffer
    const fileBuffer = await file.arrayBuffer()
    
    // Generate unique filenames
    const timestamp = Date.now()
    const sanitizedFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const modelFileName = `${userId}/${timestamp}_${sanitizedFileName}`
    const thumbnailFileName = `${userId}/${timestamp}_${sanitizedFileName.replace('.glb', '.jpg')}`
    
    // 1. Analyze model
    console.log('Analyzing model...')
    const analysis = await analyzeModel(fileBuffer)
    
    // 2. Generate thumbnail
    console.log('Generating thumbnail...')
    const thumbnailBlob = await generateThumbnail(fileBuffer)
    
    // 3. Upload model to Supabase Storage
    console.log('Uploading model to storage...')
    const { data: modelData, error: modelError } = await supabase.storage
      .from('user-uploads')
      .upload(modelFileName, file, {
        contentType: 'model/gltf-binary',
        upsert: false
      })
    
    if (modelError) {
      throw new Error(`Failed to upload model: ${modelError.message}`)
    }
    
    // 4. Upload thumbnail to Supabase Storage
    console.log('Uploading thumbnail to storage...')
    const { data: thumbnailData, error: thumbnailError } = await supabase.storage
      .from('thumbnails')
      .upload(thumbnailFileName, thumbnailBlob, {
        contentType: 'image/jpeg',
        upsert: false
      })
    
    if (thumbnailError) {
      console.warn('Failed to upload thumbnail:', thumbnailError.message)
      // Continue anyway - thumbnail is optional
    }
    
    // 5. Get public URLs
    const { data: modelUrlData } = supabase.storage
      .from('user-uploads')
      .getPublicUrl(modelFileName)
    
    const { data: thumbnailUrlData } = thumbnailData
      ? supabase.storage.from('thumbnails').getPublicUrl(thumbnailFileName)
      : { data: null }
    
    // 6. Insert metadata into bits table
    console.log('Saving metadata to database...')
    const { data: bitData, error: dbError } = await (supabase as any)
      .from('bits')
      .insert({
        user_id: userId,
        name: metadata.name,
        description: metadata.description || null,
        model_path: modelUrlData.publicUrl,
        thumbnail_path: thumbnailUrlData?.publicUrl || null,
        category: metadata.category,
        tags: metadata.tags,
        preferred_joint_types: metadata.preferredJointTypes,
        bounding_box: {
          x: analysis.boundingBox.x,
          y: analysis.boundingBox.y,
          z: analysis.boundingBox.z
        },
        vertex_count: analysis.vertexCount,
        default_material: 'plastic',
        is_public: false,
        is_approved: true
      })
      .select('id')
      .single()
    
    if (dbError) {
      // Cleanup: Delete uploaded files if database insert fails
      await supabase.storage.from('user-uploads').remove([modelFileName])
      if (thumbnailData) {
        await supabase.storage.from('thumbnails').remove([thumbnailFileName])
      }
      throw new Error(`Failed to save to database: ${dbError.message}`)
    }
    
    console.log('Upload complete!')
    return {
      success: true,
      bitId: bitData.id
    }
  } catch (error) {
    console.error('Upload failed:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred'
    }
  }
}
