'use client'

import { useGLTF } from '@react-three/drei'
import { useEffect, useRef } from 'react'
import { Mesh, MeshStandardMaterial, Material } from 'three'
import { type BitDefinition } from '@/lib/bitCatalog'
import { type MaterialPreset } from '@/lib/materials'

interface BitModelProps {
  bit: BitDefinition
  position?: [number, number, number]
  rotation?: [number, number, number]
  scale?: number
  materialOverride?: MaterialPreset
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
  materialOverride
}: BitModelProps) {
  // Load the glTF model
  const { scene } = useGLTF(bit.modelPath)
  
  console.log('[BitModel] Loading:', { name: bit.name, modelPath: bit.modelPath, sceneLoaded: !!scene })
  
  // Clone the scene for this instance
  const clonedScene = scene.clone()
  
  console.log('[BitModel] Cloned scene:', { children: clonedScene.children.length, position, scale })
  
  // Store original materials for restoration
  const originalMaterials = useRef<Map<Mesh, Material | Material[]>>(new Map())
  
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
