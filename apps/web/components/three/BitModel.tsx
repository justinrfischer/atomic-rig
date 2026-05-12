'use client'

import { useGLTF } from '@react-three/drei'
import { useEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import {
  Mesh, MeshPhysicalMaterial, MeshBasicMaterial, Material,
  BackSide, BufferGeometry, Vector3, Color, Vector2, CanvasTexture,
  EqualStencilFunc, NotEqualStencilFunc, AlwaysStencilFunc,
  ReplaceStencilOp, KeepStencilOp,
  SRGBColorSpace, NoColorSpace,
} from 'three'
import { type BitDefinition } from '@/lib/bitCatalog'
import { type MaterialChannels } from '@/lib/materialTypes'
import { useAvatarStore } from '@/lib/avatarStore'
import { getTexture } from '@/lib/proceduralTextures'
import { SELECTION_CONFIG } from '@/lib/selectionConfig'

interface BitModelProps {
  bit: BitDefinition
  position?: [number, number, number]
  rotation?: [number, number, number]
  scale?: number
  materialOverride?: MaterialChannels
  selectionType?: 'primary' | 'secondary' | null
  instanceId?: string
}

/**
 * BitModel component - Loads and displays a 3D bit model
 * Uses useGLTF from drei for efficient glTF loading with caching
 * Supports runtime PBR material overrides via MaterialChannels (MeshPhysicalMaterial)
 */
export default function BitModel({
  bit,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  materialOverride,
  selectionType = null,
  instanceId,
}: BitModelProps) {
  // Load the glTF model
  const { scene } = useGLTF(bit.modelPath)
  const { scene: threeScene } = useThree()

  // Clone the scene once per loaded model — stable reference prevents effects from
  // re-running on every React render and eliminates one-frame flashes of original
  // GLB materials (which are often MeshBasicMaterial).
  const clonedScene = useMemo(() => scene.clone(), [scene])

  // Store original materials for restoration
  const originalMaterials = useRef<Map<Mesh, Material | Material[]>>(new Map())

  // Track applied PBR materials so we can dispose them on next update
  const appliedPBRMaterials = useRef<MeshPhysicalMaterial[]>([])

  // Store outline meshes for cleanup
  const outlineMeshes = useRef<Mesh[]>([])

  const setBitMaterialFromGlb = useAvatarStore((s) => s.setBitMaterialFromGlb)

  // Capture original materials and eagerly read PBR scalars for the store.
  // Reads directly from the already-loaded Three.js scene — no re-fetch.
  // This ensures the store has correct values from the first frame rather than
  // waiting for MaterialEditor to open.
  useEffect(() => {
    if (clonedScene && originalMaterials.current.size === 0) {
      clonedScene.traverse((child) => {
        if (child instanceof Mesh) {
          originalMaterials.current.set(child, child.material)
        }
      })

      if (instanceId) {
        const inst = useAvatarStore.getState().placedBits.find(b => b.id === instanceId)
        if (inst && !inst.materialLoadedFromGlb) {
          const firstEntry = [...originalMaterials.current.values()][0]
          const rawMat = Array.isArray(firstEntry) ? firstEntry[0] : firstEntry
          const m = rawMat as MeshPhysicalMaterial | undefined
          if (m && (m as any).isMeshStandardMaterial) {
            const channels: MaterialChannels = {
              albedo: { color: [m.color.r, m.color.g, m.color.b] },
              roughness: { value: m.roughness ?? 0.5 },
              metalness: { value: m.metalness ?? 0.0 },
              normal: { scale: m.normalScale?.x ?? 1.0 },
              ao: { intensity: m.aoMapIntensity ?? 1.0 },
              emission: {
                color: [m.emissive?.r ?? 1, m.emissive?.g ?? 1, m.emissive?.b ?? 1],
                intensity: m.emissiveIntensity ?? 0,
              },
              presetId: 'default',
            }
            if ((m.clearcoat ?? 0) > 0)
              channels.clearcoat = { value: m.clearcoat, roughness: m.clearcoatRoughness ?? 0 }
            if ((m.transmission ?? 0) > 0)
              channels.transmission = { value: m.transmission, ior: m.ior ?? 1.5, thickness: m.thickness ?? 0 }
            if ((m.iridescence ?? 0) > 0)
              channels.iridescence = { value: m.iridescence, ior: m.iridescenceIOR ?? 1.3 }
            if ((m.sheen ?? 0) > 0)
              channels.sheen = {
                color: [m.sheenColor?.r ?? 1, m.sheenColor?.g ?? 1, m.sheenColor?.b ?? 1],
                roughness: m.sheenRoughness ?? 0.5,
              }
            setBitMaterialFromGlb(instanceId, channels)
          }
        }
      }
    }
  }, [clonedScene, instanceId, setBitMaterialFromGlb])
  
  // Apply material override or restore original
  useEffect(() => {
    if (!clonedScene) return

    // Dispose previously applied PBR materials to prevent GPU memory leaks
    appliedPBRMaterials.current.forEach(m => m.dispose())
    appliedPBRMaterials.current = []

    // Check whether the passed override is effectively "use the original glTF material"
    const isIdentityDefault =
      !materialOverride ||
      (materialOverride.presetId === 'default' &&
        !materialOverride.albedo?.map &&
        !materialOverride.roughness?.map &&
        !materialOverride.metalness?.map)

    // If no real user override is set, fall back to the bit's category default material
    // (e.g. primitives → PRIMITIVES_METALLIC_BLUE). If no category default either,
    // restore the original glTF materials.
    const effectiveMaterial = isIdentityDefault
      ? (bit.defaultMaterial ?? materialOverride)
      : materialOverride

    const isDefault =
      !effectiveMaterial ||
      (effectiveMaterial.presetId === 'default' &&
        !effectiveMaterial.albedo?.map &&
        !effectiveMaterial.roughness?.map &&
        !effectiveMaterial.metalness?.map)

    if (!isDefault && effectiveMaterial) {
      const ch = effectiveMaterial

      clonedScene.traverse((child) => {
        if (child instanceof Mesh) {
          const mat = new MeshPhysicalMaterial({
            // Explicitly bind the HDRI environment map so PBR lighting is
            // correct from the first frame and at every camera distance.
            // Relying on scene.environment fallback can miss updates when
            // materials are created before the Environment component mounts.
            envMap: threeScene.environment,
            envMapIntensity: 1.0,

            // Albedo — colour data → sRGB
            color: new Color(...(ch.albedo?.color ?? [1, 1, 1])),
            map: ch.albedo?.map ? getTexture(ch.albedo.map, SRGBColorSpace) : null,

            // Roughness — linear data channel (G channel)
            roughness: ch.roughness?.value ?? 0.5,
            roughnessMap: ch.roughness?.map ? getTexture(ch.roughness.map, NoColorSpace) : null,

            // Metalness — linear data channel (B channel)
            metalness: ch.metalness?.value ?? 0.0,
            metalnessMap: ch.metalness?.map ? getTexture(ch.metalness.map, NoColorSpace) : null,

            // Normal — linear direction vectors, never sRGB
            ...(ch.normal?.map
              ? {
                  normalMap: getTexture(ch.normal.map, NoColorSpace),
                  normalScale: new Vector2(ch.normal.scale ?? 1, ch.normal.scale ?? 1),
                }
              : {}),

            // AO — linear intensity channel
            aoMapIntensity: ch.ao?.intensity ?? 1,
            ...(ch.ao?.map ? { aoMap: getTexture(ch.ao.map, NoColorSpace) } : {}),

            // Emission — colour data → sRGB
            emissive: new Color(...(ch.emission?.color ?? [1, 1, 1])),
            emissiveIntensity: ch.emission?.intensity ?? 0,
            ...(ch.emission?.map ? { emissiveMap: getTexture(ch.emission.map, SRGBColorSpace) } : {}),

            // Clearcoat (MeshPhysicalMaterial)
            clearcoat: ch.clearcoat?.value ?? 0,
            clearcoatRoughness: ch.clearcoat?.roughness ?? 0,

            // Transmission / Glass
            transmission: ch.transmission?.value ?? 0,
            ior: ch.transmission?.ior ?? 1.5,
            thickness: ch.transmission?.thickness ?? 0,
            ...(ch.transmission?.value ? { transparent: true } : {}),

            // Sheen
            sheen: ch.sheen ? 1 : 0,
            ...(ch.sheen
              ? {
                  sheenColor: new Color(...ch.sheen.color),
                  sheenRoughness: ch.sheen.roughness,
                }
              : {}),

            // Iridescence
            iridescence: ch.iridescence?.value ?? 0,
            iridescenceIOR: ch.iridescence?.ior ?? 1.3,
          })

          child.material = mat
          appliedPBRMaterials.current.push(mat)
        }
      })
    } else {
      // Restore original glTF materials, overlaying any scalar overrides from materialChannels.
      // Cloning the original preserves embedded textures while letting user edits (roughness,
      // metalness, emission, etc.) take visual effect even when presetId is 'default'.
      clonedScene.traverse((child) => {
        if (child instanceof Mesh) {
          const original = originalMaterials.current.get(child) as MeshPhysicalMaterial | undefined
          if (!original) return
          const mat = original.clone() as MeshPhysicalMaterial
          if (effectiveMaterial) {
            const ch = effectiveMaterial
            if (ch.albedo?.color) mat.color = new Color(...ch.albedo.color)
            if (ch.roughness?.value !== undefined) mat.roughness = ch.roughness.value
            if (ch.metalness?.value !== undefined) mat.metalness = ch.metalness.value
            if (ch.normal?.scale !== undefined) mat.normalScale = new Vector2(ch.normal.scale, ch.normal.scale)
            if (ch.ao?.intensity !== undefined) mat.aoMapIntensity = ch.ao.intensity
            if (ch.emission) {
              mat.emissive = new Color(...ch.emission.color)
              mat.emissiveIntensity = ch.emission.intensity
            }
            if (ch.clearcoat) {
              mat.clearcoat = ch.clearcoat.value
              mat.clearcoatRoughness = ch.clearcoat.roughness
            }
            if (ch.transmission) {
              mat.transmission = ch.transmission.value
              mat.ior = ch.transmission.ior
              mat.thickness = ch.transmission.thickness
            }
          }
          mat.needsUpdate = true
          child.material = mat
          appliedPBRMaterials.current.push(mat)
        }
      })
    }
  }, [materialOverride, clonedScene, bit, threeScene.environment])
  
  // Apply outline effect using stencil buffer for clean edge-only outline
  useEffect(() => {
    if (!clonedScene) return
    
    // Clean up old outline meshes and restore stencil settings
    outlineMeshes.current.forEach(mesh => {
      mesh.geometry.dispose()
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach(m => m.dispose())
      } else {
        mesh.material.dispose()
      }
      mesh.parent?.remove(mesh)
    })
    outlineMeshes.current = []
    
    // Reset stencil on all original meshes
    clonedScene.traverse((child) => {
      if (child instanceof Mesh && child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material]
        mats.forEach((mat: Material) => {
          mat.stencilWrite = false
        })
        child.renderOrder = 0
      }
    })
    
    if (selectionType) {
      const config = selectionType === 'primary' 
        ? SELECTION_CONFIG.primary 
        : SELECTION_CONFIG.secondary
      
      // STEP 1: Make each original mesh write to the stencil buffer
      // This marks all pixels where the original geometry is visible
      // Set renderOrder to ensure originals render BEFORE outlines
      clonedScene.traverse((child) => {
        if (child instanceof Mesh && child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material]
          mats.forEach((mat: Material) => {
            mat.stencilWrite = true
            mat.stencilRef = 1
            mat.stencilFunc = AlwaysStencilFunc
            mat.stencilZPass = ReplaceStencilOp
            mat.stencilFail = KeepStencilOp
            mat.stencilZFail = KeepStencilOp
          })
          child.renderOrder = 1  // Render first
        }
      })
      
      // STEP 2: Create scaled outline meshes that render ONLY 
      // where the stencil is NOT set (i.e., only at the edges)
      clonedScene.traverse((child) => {
        if (child instanceof Mesh && child.geometry) {
          const originalGeometry = child.geometry as BufferGeometry
          const outlineGeometry = originalGeometry.clone()
          
          // Get position attribute
          const positions = outlineGeometry.attributes.position
          
          // Calculate the true centroid
          const centroid = new Vector3(0, 0, 0)
          for (let i = 0; i < positions.count; i++) {
            centroid.x += positions.getX(i)
            centroid.y += positions.getY(i)
            centroid.z += positions.getZ(i)
          }
          centroid.divideScalar(positions.count)
          
          // Scale each vertex from the centroid
          const scaleAmount = 1 + config.thickness * SELECTION_CONFIG.outlineScale
          
          for (let i = 0; i < positions.count; i++) {
            const x = positions.getX(i)
            const y = positions.getY(i)
            const z = positions.getZ(i)
            
            positions.setXYZ(i,
              centroid.x + (x - centroid.x) * scaleAmount,
              centroid.y + (y - centroid.y) * scaleAmount,
              centroid.z + (z - centroid.z) * scaleAmount
            )
          }
          
          positions.needsUpdate = true
          
          // Outline renders ONLY where stencil != 1 (outside the original shape)
          // BackSide + stencil masking gives clean silhouette edges.
          // transparent: true with high renderOrder ensures outlines render
          // AFTER the gaussian splat (which renders in the transparent pass).
          // depthTest: true still respects depth from solid geometry.
          const outlineMat = new MeshBasicMaterial({
            color: config.color,
            side: BackSide,
            transparent: true,
            opacity: config.opacity,
            depthTest: true,
            depthWrite: false,
            stencilWrite: true,
            stencilRef: 1,
            stencilFunc: NotEqualStencilFunc,
            stencilFail: KeepStencilOp,
            stencilZFail: KeepStencilOp,
            stencilZPass: ReplaceStencilOp  // Write so overlapping outlines don't double-draw
          })
          
          const outlineMesh = new Mesh(outlineGeometry, outlineMat)
          
          // Tag as helper geometry so GLB export can strip it
          outlineMesh.userData = { isSelectionOutline: true }
          
          outlineMesh.position.copy(child.position)
          outlineMesh.rotation.copy(child.rotation)
          outlineMesh.scale.copy(child.scale)
          outlineMesh.renderOrder = 999  // Render last, after gaussian splat environment
          outlineMesh.frustumCulled = false
          
          child.parent?.add(outlineMesh)
          outlineMeshes.current.push(outlineMesh)
        }
      })
    }
    
    return () => {
      // Cleanup on unmount
      outlineMeshes.current.forEach(mesh => {
        mesh.geometry.dispose()
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach(m => m.dispose())
        } else {
          mesh.material.dispose()
        }
        mesh.parent?.remove(mesh)
      })
      outlineMeshes.current = []
      
      // Reset stencil on original meshes
      clonedScene.traverse((child) => {
        if (child instanceof Mesh && child.material) {
          const mat = child.material as Material
          mat.stencilWrite = false
        }
      })
    }
  }, [selectionType, clonedScene, materialOverride])
  
  return (
    <primitive 
      object={clonedScene} 
      position={position}
      rotation={rotation}
      scale={scale}
    />
  )
}

/**
 * Preload a bit model for better performance
 */
export function preloadBit(modelPath: string) {
  useGLTF.preload(modelPath)
}
