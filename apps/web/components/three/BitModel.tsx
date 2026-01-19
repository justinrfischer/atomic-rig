'use client'

import { useGLTF } from '@react-three/drei'
import { useEffect } from 'react'
import { Mesh, MeshStandardMaterial } from 'three'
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
  
  // Clone the scene for this instance
  const clonedScene = scene.clone()
  
  // Apply material override if provided
  useEffect(() => {
    if (materialOverride && clonedScene) {
      clonedScene.traverse((child) => {
        if (child instanceof Mesh) {
          // Create new material with override properties
          // This doesn't modify the original model's materials
          child.material = new MeshStandardMaterial(materialOverride.properties)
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
