/**
 * Skeleton System - New implementation using GLB-based skeletons
 * 
 * This replaces the old hardcoded skeleton with a dynamic loader
 * that can work with any rigged GLB file (Mixamo, custom, etc.)
 */

import { Vector3, Quaternion, Bone as ThreeBone, Object3D } from 'three'
import { loadSkeletonFromGLB, type SkeletonData, type SkeletonBone } from './skeletonLoader'

// Re-export types
export type { SkeletonData, SkeletonBone }

/**
 * Current active skeleton
 */
let activeSkeleton: SkeletonData | null = null

/**
 * Map of bone names to actual Three.js Bone objects
 * This allows bits to be parented directly to bones for animation
 */
let boneObjects: Map<string, ThreeBone | Object3D> = new Map()

/**
 * Skeleton configuration
 */
export const SKELETON_CONFIG = {
  meshPath: '/models/skeleton/mixamo_skel.glb',
  sphereSize: 0.03, // Size of selection spheres (smaller for more bones)
  sphereColor: 0x00ff00,
  hoverColor: 0x00ffff,
  selectedColor: 0xff00ff
}

/**
 * Initialize skeleton system
 * Call this once on app load
 */
export async function initializeSkeleton(): Promise<SkeletonData> {
  if (activeSkeleton) {
    return activeSkeleton
  }
  
  console.log('[Skeleton] Loading skeleton from:', SKELETON_CONFIG.meshPath)
  activeSkeleton = await loadSkeletonFromGLB(SKELETON_CONFIG.meshPath)
  console.log('[Skeleton] Loaded', activeSkeleton.boneNames.length, 'bones')
  
  return activeSkeleton
}

/**
 * Get the active skeleton data
 */
export function getActiveSkeleton(): SkeletonData | null {
  return activeSkeleton
}

/**
 * Get bone by name (backward compatible with old getJoint function)
 */
export function getBone(boneName: string): SkeletonBone | null {
  if (!activeSkeleton) {
    console.warn('[Skeleton] Skeleton not initialized. Call initializeSkeleton() first.')
    return null
  }
  
  return activeSkeleton.bones[boneName] || null
}

/**
 * Get all bone names
 */
export function getAllBoneNames(): string[] {
  if (!activeSkeleton) {
    return []
  }
  return activeSkeleton.boneNames
}

/**
 * Check if bone exists
 */
export function hasBone(boneName: string): boolean {
  if (!activeSkeleton) {
    return false
  }
  return boneName in activeSkeleton.bones
}

/**
 * Backward compatibility: getJoint() function
 * Maps to getBone() for compatibility with existing code
 */
export function getJoint(_skeletonDef: any, jointId: string): SkeletonBone | null {
  return getBone(jointId)
}

/**
 * Set bone objects from loaded GLTF scene
 * Call this after loading the skeleton mesh to enable bone parenting
 */
export function setBoneObjects(bones: Map<string, ThreeBone | Object3D>) {
  boneObjects = bones
  console.log(`[Skeleton] Stored ${bones.size} bone object references`)
  console.log(`[Skeleton] Sample bone names:`, Array.from(bones.keys()).slice(0, 10))
}

/**
 * Get Three.js bone object by name
 * Returns the actual Three.js object that can be used for parenting
 */
export function getBoneObject(boneName: string): ThreeBone | Object3D | null {
  const bone = boneObjects.get(boneName)
  if (!bone) {
    console.warn(`[Skeleton] Bone object not found: "${boneName}". Available bones:`, Array.from(boneObjects.keys()).slice(0, 5))
  }
  return bone || null
}

/**
 * Clear bone object references (cleanup)
 */
export function clearBoneObjects() {
  boneObjects.clear()
}

// Export types for backward compatibility
export type Joint = SkeletonBone

// Legacy export (not used anymore but kept for compatibility during migration)
export const BipedalSkeletonV1 = null
