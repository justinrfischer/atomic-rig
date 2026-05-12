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
import { defaultChannels, type MaterialChannels } from './materialTypes'

// Dynamic imports for Three.js (client-only)
const loadThree = async () => {
  if (typeof window === 'undefined') {
    throw new Error('Three.js functions can only be called in the browser')
  }
  const THREE = await import('three')
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
  return { THREE, GLTFLoader }
}

const loadThreeWithExporter = async () => {
  const base = await loadThree()
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js')
  return { ...base, GLTFExporter }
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

export interface NormalsCheckResult {
  /** 'ok' — all meshes have valid normals
   *  'missing' — one or more meshes have no NORMAL attribute
   *  'corrupt' — NORMAL attribute present but contains NaN values */
  status: 'ok' | 'missing' | 'corrupt'
  meshesAffected: number
  totalMeshes: number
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
// Normals Check & Repair
// ============================================

/**
 * Checks all meshes in a GLB for missing or corrupt vertex normals.
 * Missing = no NORMAL attribute. Corrupt = NORMAL attribute contains NaN values.
 * Does not modify the file.
 */
export async function checkNormals(fileBuffer: ArrayBuffer): Promise<NormalsCheckResult> {
  const { THREE, GLTFLoader } = await loadThree()

  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader()
    loader.parse(
      fileBuffer,
      '',
      (gltf) => {
        let totalMeshes = 0
        let missingCount = 0
        let corruptCount = 0

        gltf.scene.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            totalMeshes++
            const normals = child.geometry.attributes.normal

            if (!normals) {
              missingCount++
              return
            }

            // Check for NaN values in the normal data
            const arr = normals.array as Float32Array
            for (let i = 0; i < arr.length; i++) {
              if (isNaN(arr[i])) {
                corruptCount++
                break
              }
            }
          }
        })

        if (missingCount > 0) {
          resolve({ status: 'missing', meshesAffected: missingCount, totalMeshes })
        } else if (corruptCount > 0) {
          resolve({ status: 'corrupt', meshesAffected: corruptCount, totalMeshes })
        } else {
          resolve({ status: 'ok', meshesAffected: 0, totalMeshes })
        }
      },
      (error) => reject(new Error(`Failed to parse GLB for normals check: ${error instanceof Error ? error.message : 'Parse error'}`))
    )
  })
}

/**
 * Computes smooth vertex normals for any mesh missing a NORMAL attribute,
 * then re-exports the scene as a GLB binary. Returns the new ArrayBuffer.
 * Meshes that already have normals are untouched.
 */
export async function computeNormals(fileBuffer: ArrayBuffer): Promise<ArrayBuffer> {
  const { THREE, GLTFLoader, GLTFExporter } = await loadThreeWithExporter()

  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader()
    loader.parse(
      fileBuffer,
      '',
      (gltf) => {
        gltf.scene.traverse((child) => {
          if (child instanceof THREE.Mesh && !child.geometry.attributes.normal) {
            child.geometry.computeVertexNormals()
          }
        })

        const exporter = new GLTFExporter()
        exporter.parse(
          gltf.scene,
          (result) => {
            if (result instanceof ArrayBuffer) {
              resolve(result)
            } else {
              reject(new Error('GLTFExporter returned JSON instead of binary'))
            }
          },
          (error) => reject(new Error(`GLTFExporter failed: ${error instanceof Error ? error.message : String(error)}`)),
          { binary: true }
        )
      },
      (error) => reject(new Error(`Failed to parse GLB for normal computation: ${error instanceof Error ? error.message : 'Parse error'}`))
    )
  })
}

// Shared load → transform → export pipeline for all GLB geometry operations.
// Only call from browser — requires Three.js and GLTFExporter.
async function withGltfTransform(
  fileBuffer: ArrayBuffer,
  transform: (scene: any, THREE: any) => void | Promise<void>,
): Promise<ArrayBuffer> {
  const { THREE, GLTFLoader, GLTFExporter } = await loadThreeWithExporter()

  const gltf = await new Promise<{ scene: any }>((resolve, reject) => {
    new GLTFLoader().parse(fileBuffer, '', resolve, reject)
  })

  await transform(gltf.scene, THREE)

  return new Promise<ArrayBuffer>((resolve, reject) => {
    new GLTFExporter().parse(
      gltf.scene,
      (result) => resolve(result instanceof ArrayBuffer ? result : new TextEncoder().encode(JSON.stringify(result)).buffer),
      reject,
      { binary: true },
    )
  })
}

/**
 * Bakes a rotation into GLB mesh vertex positions.
 * Corrects canonical orientation so runPlacement() auto-aligns to the correct axis.
 */
export async function bakeRotation(
  fileBuffer: ArrayBuffer,
  euler: [number, number, number],
): Promise<ArrayBuffer> {
  return withGltfTransform(fileBuffer, (scene, THREE) => {
    const rotMatrix = new THREE.Matrix4().makeRotationFromEuler(
      new THREE.Euler(euler[0], euler[1], euler[2], 'XYZ'),
    )
    scene.traverse((child: any) => {
      const mesh = child as InstanceType<typeof THREE.Mesh>
      if (mesh.isMesh && mesh.geometry) {
        mesh.geometry = mesh.geometry.clone()
        mesh.geometry.applyMatrix4(rotMatrix)
      }
    })
  })
}

/**
 * Repositions all mesh geometry so the scene's bounding box center lands at the GLB origin.
 * Fixes bits that auto-place off-center because the pivot was not at the mesh center on export.
 */
export async function centerMeshPivot(fileBuffer: ArrayBuffer): Promise<ArrayBuffer> {
  const { THREE, GLTFLoader, GLTFExporter } = await loadThreeWithExporter()

  const gltf = await new Promise<{ scene: any }>((resolve, reject) => {
    new GLTFLoader().parse(fileBuffer, '', resolve, reject)
  })

  gltf.scene.updateMatrixWorld(true)

  const bbox = new THREE.Box3()
  gltf.scene.traverse((child: any) => {
    if (child.isMesh && child.geometry) {
      child.geometry.computeBoundingBox()
      if (child.geometry.boundingBox) {
        bbox.union(child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld))
      }
    }
  })

  if (bbox.isEmpty()) return fileBuffer

  const center = new THREE.Vector3()
  bbox.getCenter(center)

  // Convert world-space center to each mesh's local space so the translation is
  // correct regardless of parent transform hierarchy.
  gltf.scene.traverse((child: any) => {
    if (child.isMesh && child.geometry) {
      const localCenter = center.clone().applyMatrix4(child.matrixWorld.clone().invert())
      child.geometry = child.geometry.clone()
      child.geometry.translate(-localCenter.x, -localCenter.y, -localCenter.z)
    }
  })

  return new Promise<ArrayBuffer>((resolve, reject) => {
    new GLTFExporter().parse(
      gltf.scene,
      (result: any) => resolve(result instanceof ArrayBuffer ? result : new TextEncoder().encode(JSON.stringify(result)).buffer),
      reject,
      { binary: true },
    )
  })
}

/**
 * Bakes MaterialChannels PBR values onto all meshes and re-exports the GLB.
 * Writes all channels that readMaterialFromGlb can read, ensuring round-trip fidelity.
 */
export async function setDefaultMaterial(
  fileBuffer: ArrayBuffer,
  channels: MaterialChannels,
): Promise<ArrayBuffer> {
  return withGltfTransform(fileBuffer, (scene, THREE) => {
    scene.traverse((child: any) => {
      const mesh = child as InstanceType<typeof THREE.Mesh>
      if (mesh.isMesh && mesh.material) {
        const existing = mesh.material as InstanceType<typeof THREE.MeshStandardMaterial>
        // Always use MeshPhysicalMaterial so KHR extension properties (clearcoat,
        // transmission, iridescence, sheen) are serialised by GLTFExporter.
        const m = new THREE.MeshPhysicalMaterial({
          map: existing.map ?? null,
          normalMap: existing.normalMap ?? null,
          aoMap: existing.aoMap ?? null,
          emissiveMap: existing.emissiveMap ?? null,
          roughnessMap: existing.roughnessMap ?? null,
          metalnessMap: existing.metalnessMap ?? null,
        })
        if (channels.albedo?.color) m.color = new THREE.Color(...channels.albedo.color)
        if (channels.roughness?.value !== undefined) m.roughness = channels.roughness.value
        if (channels.metalness?.value !== undefined) m.metalness = channels.metalness.value
        if (channels.normal?.scale !== undefined) m.normalScale = new THREE.Vector2(channels.normal.scale, channels.normal.scale)
        if (channels.ao?.intensity !== undefined) m.aoMapIntensity = channels.ao.intensity
        if (channels.emission) {
          m.emissive = new THREE.Color(...channels.emission.color)
          m.emissiveIntensity = channels.emission.intensity
        }
        if (channels.clearcoat) {
          m.clearcoat = channels.clearcoat.value
          m.clearcoatRoughness = channels.clearcoat.roughness
        }
        if (channels.transmission) {
          m.transmission = channels.transmission.value
          m.ior = channels.transmission.ior
          m.thickness = channels.transmission.thickness
        }
        if (channels.iridescence) {
          m.iridescence = channels.iridescence.value
          m.iridescenceIOR = channels.iridescence.ior
        }
        if (channels.sheen) {
          m.sheen = 1.0
          m.sheenRoughness = channels.sheen.roughness
          m.sheenColor = new THREE.Color(...channels.sheen.color)
        }
        m.needsUpdate = true
        mesh.material = m
      }
    })
  })
}

/**
 * Reads PBR material properties from the first mesh in a GLB and returns
 * them as MaterialChannels. Used to initialize the bit editor with the
 * values already baked into the file.
 * Procedural maps are not reconstructed — only flat values are returned.
 */
export async function readMaterialFromGlb(buffer: ArrayBuffer): Promise<MaterialChannels> {
  const { GLTFLoader } = await loadThree()

  const gltf = await new Promise<{ scene: any }>((resolve, reject) => {
    new GLTFLoader().parse(buffer, '', resolve, reject)
  })

  let mat: any = null
  gltf.scene.traverse((child: any) => {
    if (!mat && child.isMesh && child.material) {
      mat = child.material
    }
  })

  if (!mat) return defaultChannels('default')

  const channels: MaterialChannels = {
    albedo: {
      color: [mat.color?.r ?? 1, mat.color?.g ?? 1, mat.color?.b ?? 1],
    },
    roughness: { value: mat.roughness ?? 0.5 },
    metalness: { value: mat.metalness ?? 0.0 },
    normal: { scale: mat.normalScale?.x ?? 1.0 },
    ao: { intensity: mat.aoMapIntensity ?? 1.0 },
    emission: {
      color: [mat.emissive?.r ?? 1, mat.emissive?.g ?? 1, mat.emissive?.b ?? 1],
      intensity: mat.emissiveIntensity ?? 0,
    },
    // 'default' tells BitModel to use the original embedded GLB material (preserving
    // textures and appearance). Scalar values above are still read for the editor UI.
    presetId: 'default',
  }

  if ((mat.clearcoat ?? 0) > 0) {
    channels.clearcoat = {
      value: mat.clearcoat,
      roughness: mat.clearcoatRoughness ?? 0,
    }
  }

  if ((mat.transmission ?? 0) > 0) {
    channels.transmission = {
      value: mat.transmission,
      ior: mat.ior ?? 1.5,
      thickness: mat.thickness ?? 0.5,
    }
  }

  if ((mat.iridescence ?? 0) > 0) {
    channels.iridescence = {
      value: mat.iridescence,
      ior: mat.iridescenceIOR ?? 1.3,
    }
  }

  if ((mat.sheen ?? 0) > 0) {
    channels.sheen = {
      color: [mat.sheenColor?.r ?? 1, mat.sheenColor?.g ?? 1, mat.sheenColor?.b ?? 1],
      roughness: mat.sheenRoughness ?? 0.5,
    }
  }

  return channels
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

export async function generateThumbnail(fileBuffer: ArrayBuffer, materialChannels?: MaterialChannels): Promise<Blob> {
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

          // ── Material override ───────────────────────────────────────────
          // When a MaterialChannels spec is provided (e.g. PRIMITIVES_METALLIC_BLUE)
          // replace every mesh material with a MeshPhysicalMaterial so the
          // thumbnail matches the in-editor look for that category.
          if (materialChannels) {
            const ch = materialChannels
            const overrideMat = new THREE.MeshPhysicalMaterial({
              color: new THREE.Color(
                ch.albedo?.color?.[0] ?? 1,
                ch.albedo?.color?.[1] ?? 1,
                ch.albedo?.color?.[2] ?? 1,
              ),
              roughness:        ch.roughness?.value   ?? 0.5,
              metalness:        ch.metalness?.value   ?? 0.0,
              normalScale:      new THREE.Vector2(ch.normal?.scale ?? 1, ch.normal?.scale ?? 1),
              aoMapIntensity:   ch.ao?.intensity      ?? 1,
              emissive:         new THREE.Color(
                ch.emission?.color?.[0] ?? 1,
                ch.emission?.color?.[1] ?? 1,
                ch.emission?.color?.[2] ?? 1,
              ),
              emissiveIntensity: ch.emission?.intensity ?? 0,
              ...(ch.clearcoat ? {
                clearcoat:          ch.clearcoat.value,
                clearcoatRoughness: ch.clearcoat.roughness,
              } : {}),
            })
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            scene.traverse((child: any) => {
              if (child.isMesh) {
                child.material = overrideMat
              }
            })
          }
          
          // Create offscreen renderer with square resolution and alpha
          const width = 512
          const height = 512
          const renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: true,
            preserveDrawingBuffer: true
          })
          renderer.setSize(width, height)
          renderer.setPixelRatio(2) // Crisp 2x
          renderer.setClearColor(0x000000, 0) // Fully transparent background
          // Match R3F Canvas defaults — these three together are the main reason
          // thumbnail renderers look darker than the editor
          renderer.toneMapping = THREE.ACESFilmicToneMapping
          renderer.toneMappingExposure = 1.0
          renderer.outputColorSpace = THREE.SRGBColorSpace
          
          // Create camera — square canvas so aspect ratio is 1, fovY = 45°
          const fovYDeg = 45
          const camera = new THREE.PerspectiveCamera(fovYDeg, 1, 0.01, 1000)

          // Compute bounding box
          const box = new THREE.Box3().setFromObject(scene)
          const center = new THREE.Vector3()
          box.getCenter(center)

          // ── Exact bounding-box fill ─────────────────────────────────────────
          // Camera direction: classic 3/4 product-shot angle
          const viewDir = new THREE.Vector3(1, 0.75, 1).normalize()
          const worldUp  = new THREE.Vector3(0, 1, 0)

          // Build an orthonormal camera basis
          const camRight = new THREE.Vector3()
            .crossVectors(viewDir, worldUp)
            .normalize()
          // Recompute up so it's truly perpendicular to viewDir
          const camUp = new THREE.Vector3()
            .crossVectors(camRight, viewDir)
            .normalize()

          // Half-extents of the frustum at depth 1 (aspect = 1)
          const halfH = Math.tan((fovYDeg * Math.PI) / 180 / 2)
          const halfW = halfH // aspect = 1

          // Iterate all 8 AABB corners and compute the minimum camera pullback D
          // such that every corner projects inside [-1, 1] NDC on both axes.
          //
          // For a corner `p`, relative to center:
          //   dot_d = projection onto viewDir  (depth component)
          //   dot_r = projection onto camRight (horizontal component, D-independent)
          //   dot_u = projection onto camUp    (vertical component,   D-independent)
          //
          // In-frustum requires:  D  >= dot_d + |dot_r| / halfW
          //                        D  >= dot_d + |dot_u| / halfH
          let D = 0
          const { min: bmin, max: bmax } = box
          for (const x of [bmin.x, bmax.x]) {
            for (const y of [bmin.y, bmax.y]) {
              for (const z of [bmin.z, bmax.z]) {
                const rel = new THREE.Vector3(x - center.x, y - center.y, z - center.z)
                const dotD = rel.dot(viewDir)
                const dotR = rel.dot(camRight)
                const dotU = rel.dot(camUp)
                D = Math.max(D, dotD + Math.abs(dotR) / halfW)
                D = Math.max(D, dotD + Math.abs(dotU) / halfH)
              }
            }
          }
          D *= 1.005 // 0.5% margin — prevents exact-edge clipping artefacts

          camera.position.copy(center).addScaledVector(viewDir, D)
          camera.lookAt(center)
          camera.near = D * 0.01
          camera.far  = D * 10
          camera.updateProjectionMatrix()
          
          // Three-point light rig — intensities tuned to match editor
          const lightScene = new THREE.Scene()

          // IBL environment — matches the editor's <Environment preset="city">
          // RoomEnvironment is built into Three.js and gives a similar neutral fill
          const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js')
          const pmremGenerator = new THREE.PMREMGenerator(renderer)
          lightScene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture
          pmremGenerator.dispose()

          // Key light — warm, from upper-right
          const keyLight = new THREE.DirectionalLight(0xfff5e0, 0.8)
          keyLight.position.set(5, 8, 6)
          lightScene.add(keyLight)

          // Fill light — cool, from left
          const fillLight = new THREE.DirectionalLight(0xd0e8ff, 0.3)
          fillLight.position.set(-6, 4, 3)
          lightScene.add(fillLight)

          // Ambient fill
          const ambientLight = new THREE.AmbientLight(0xffffff, 0.5)
          lightScene.add(ambientLight)

          // Move model into light scene for rendering
          lightScene.add(scene)
          
          // Render
          renderer.render(lightScene, camera)
          
          // Convert canvas to PNG blob (preserves alpha)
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
            'image/png'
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
    const thumbnailFileName = `${userId}/${timestamp}_${sanitizedFileName.replace('.glb', '.png')}`
    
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
        contentType: 'image/png',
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
