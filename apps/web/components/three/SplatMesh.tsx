'use client'

import { useSplatLoader } from '@/lib/splatLoader'
import { SplatMesh as SparkSplatMesh } from '@sparkjsdev/spark'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'

interface SplatMeshProps {
  /** Path to the splat file (.ply, .splat, .ksplat, .spz) */
  url: string
  /** Position in 3D space [x, y, z] */
  position?: [number, number, number]
  /** Rotation in radians [x, y, z] */
  rotation?: [number, number, number]
  /** Scale factor (uniform scaling) */
  scale?: number
  /** Color tint to apply to all splats (default: white) */
  recolor?: THREE.Color | string
  /** Global opacity multiplier (0-1, default: 1) */
  opacity?: number
  /** Whether the splat is visible */
  visible?: boolean
}

/**
 * SplatMesh component - Displays a Gaussian splat file in the scene
 * Uses Spark's SplatMesh for high-quality splat rendering
 * Follows the same pattern as BitModel for consistency
 * 
 * @example
 * <SplatMesh 
 *   url="/models/environment/room.ply"
 *   position={[0, 0, 0]}
 *   scale={2}
 * />
 */
export default function SplatMesh({
  url,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  recolor,
  opacity = 1,
  visible = true
}: SplatMeshProps) {
  // Load the splat mesh
  const splatMesh = useSplatLoader(url)
  const meshRef = useRef<SparkSplatMesh | null>(null)

  console.log('[SplatMesh] Rendering:', { 
    url, 
    loaded: !!splatMesh, 
    position, 
    scale,
    numSplats: splatMesh?.numSplats 
  })

  // Apply transform and appearance properties when mesh loads or props change
  useEffect(() => {
    if (!splatMesh) return

    meshRef.current = splatMesh

    // Set position
    splatMesh.position.set(position[0], position[1], position[2])

    // Set rotation
    splatMesh.rotation.set(rotation[0], rotation[1], rotation[2])

    // Set scale (SplatMesh only supports uniform scaling)
    splatMesh.scale.set(scale, scale, scale)

    // Set visibility
    splatMesh.visible = visible

    // Set recolor if provided
    if (recolor) {
      if (typeof recolor === 'string') {
        splatMesh.recolor.set(recolor)
      } else {
        splatMesh.recolor.copy(recolor)
      }
    }

    // Set opacity
    splatMesh.opacity = opacity

    console.log('[SplatMesh] Applied transforms:', {
      position: splatMesh.position.toArray(),
      rotation: splatMesh.rotation.toArray(),
      scale: splatMesh.scale.toArray(),
      opacity: splatMesh.opacity,
      visible: splatMesh.visible
    })
  }, [splatMesh, position, rotation, scale, recolor, opacity, visible])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (meshRef.current) {
        console.log('[SplatMesh] Cleaning up:', url)
        // Note: We don't call dispose() here because the mesh is cached
        // The cache manager handles disposal when clearing cache
      }
    }
  }, [url])

  // Show nothing until loaded (Suspense boundary handles loading state)
  if (!splatMesh) {
    return null
  }

  // Render the splat mesh as a primitive
  return <primitive object={splatMesh} />
}
