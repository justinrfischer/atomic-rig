'use client'

import { useGLTF } from '@react-three/drei'
import { useEffect, useRef } from 'react'
import { 
  Mesh, MeshStandardMaterial, MeshBasicMaterial, Material, 
  BackSide, BufferGeometry, Vector3,
  EqualStencilFunc, NotEqualStencilFunc, AlwaysStencilFunc,
  ReplaceStencilOp, KeepStencilOp
} from 'three'
import { type BitDefinition } from '@/lib/bitCatalog'
import { type MaterialPreset } from '@/lib/materials'
import { SELECTION_CONFIG } from '@/lib/selectionConfig'

interface BitModelProps {
  bit: BitDefinition
  position?: [number, number, number]
  rotation?: [number, number, number]
  scale?: number
  materialOverride?: MaterialPreset
  selectionType?: 'primary' | 'secondary' | null
}

/**
 * BitModel component - Loads and displays a 3D bit model
 * Uses useGLTF from drei for efficient glTF loading with caching
 * Supports runtime material overrides without modifying original model
 */
export default function BitModel({ 
  bit, 
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  materialOverride,
  selectionType = null
}: BitModelProps) {
  // Load the glTF model
  const { scene } = useGLTF(bit.modelPath)
  
  // Clone the scene for this instance
  const clonedScene = scene.clone()
  
  // Store original materials for restoration
  const originalMaterials = useRef<Map<Mesh, Material | Material[]>>(new Map())
  
  // Store outline meshes for cleanup
  const outlineMeshes = useRef<Mesh[]>([])
  
  // Store original materials on first render
  useEffect(() => {
    if (clonedScene && originalMaterials.current.size === 0) {
      clonedScene.traverse((child) => {
        if (child instanceof Mesh) {
          originalMaterials.current.set(child, child.material)
        }
      })
    }
  }, [clonedScene])
  
  // Apply material override or restore original
  useEffect(() => {
    if (!clonedScene) return
    
    if (materialOverride && materialOverride.id !== 'default') {
      // Apply material override
      clonedScene.traverse((child) => {
        if (child instanceof Mesh) {
          child.material = new MeshStandardMaterial(materialOverride.properties)
        }
      })
    } else {
      // Restore original materials
      clonedScene.traverse((child) => {
        if (child instanceof Mesh) {
          const original = originalMaterials.current.get(child)
          if (original) {
            child.material = original
          }
        }
      })
    }
  }, [materialOverride, clonedScene])
  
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
  }, [selectionType, clonedScene])
  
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
