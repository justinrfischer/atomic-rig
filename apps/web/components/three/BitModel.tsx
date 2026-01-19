'use client'

import { useGLTF } from '@react-three/drei'
import { type BitDefinition } from '@/lib/bitCatalog'

interface BitModelProps {
  bit: BitDefinition
  position?: [number, number, number]
  rotation?: [number, number, number]
  scale?: number
}

/**
 * BitModel component - Loads and displays a 3D bit model
 * Uses useGLTF from drei for efficient glTF loading with caching
 */
export default function BitModel({ 
  bit, 
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1 
}: BitModelProps) {
  // Load the glTF model
  const { scene } = useGLTF(bit.modelPath)
  
  return (
    <primitive 
      object={scene.clone()} 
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
