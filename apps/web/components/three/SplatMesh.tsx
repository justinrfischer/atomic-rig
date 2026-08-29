'use client'

import { useSplatLoader } from '@/lib/splatLoader'
import { SplatMesh as SparkSplatMesh } from '@sparkjsdev/spark'
import { useEffect, useRef } from 'react'
import { useThree } from '@react-three/fiber'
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
 *   url={assetUrl('/models/environment/room.ply')}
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
  const { scene } = useThree()

  // Add/remove splat mesh from scene and apply transforms
  useEffect(() => {
    if (!splatMesh) return

    meshRef.current = splatMesh

    // CRITICAL: Always remove from any parent first to ensure clean state
    // When navigating, the cached mesh might be attached to the old (now destroyed) scene
    if (splatMesh.parent) {
      splatMesh.parent.remove(splatMesh)
    }

    // Force update of matrix world to ensure proper rendering after scene change
    splatMesh.matrixAutoUpdate = true
    splatMesh.matrixWorldNeedsUpdate = true

    // Add to the current scene
    scene.add(splatMesh)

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

    // Cleanup: remove from scene when component unmounts or mesh changes
    return () => {
      if (splatMesh && scene.children.includes(splatMesh)) {
        scene.remove(splatMesh)
      }
    }
  }, [splatMesh, scene, position, rotation, scale, recolor, opacity, visible])

  // Show nothing until loaded (scene.add handles the actual rendering)
  if (!splatMesh) {
    return null
  }

  // Return null because we're manually managing scene.add/remove above
  return null
}
