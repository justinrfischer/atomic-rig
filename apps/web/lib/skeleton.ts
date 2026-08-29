/**
 * Skeleton System - New implementation using GLB-based skeletons
 * 
 * This replaces the old hardcoded skeleton with a dynamic loader
 * that can work with any rigged GLB file (Mixamo, custom, etc.)
 */

import { Vector3, Quaternion, Bone as ThreeBone, Object3D } from 'three'
import { loadSkeletonFromGLB, type SkeletonData, type SkeletonBone } from './skeletonLoader'
import { assetUrl } from './assetUrl'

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
  meshPath: assetUrl('/models/skeleton/mixamo_skel.glb'),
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
  
  activeSkeleton = await loadSkeletonFromGLB(SKELETON_CONFIG.meshPath)
  
  return activeSkeleton
}

/**
 * Get the active skeleton data
 */
export function getActiveSkeleton(): SkeletonData | null {
  return activeSkeleton
}

/**
 * Set the active skeleton data directly (from an already-loaded GLTF).
 * This avoids a second HTTP request inside initializeSkeleton().
 */
export function setActiveSkeleton(data: SkeletonData): void {
  activeSkeleton = data
}

/**
 * Get bone by name (backward compatible with old getJoint function)
 */
export function getBone(boneName: string): SkeletonBone | null {
  if (!activeSkeleton) {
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
  // Notify any listeners (e.g. TransformableBit) that bone objects are now available.
  // This allows components that rendered before bones were ready to re-attempt parenting.
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skeletonBoneObjectsReady'))
  }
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
 * Get the full bone objects map — used by GLB export to build a THREE.Skeleton
 */
export function getBoneObjects(): Map<string, ThreeBone | Object3D> {
  return boneObjects
}

/**
 * Clear bone object references (cleanup)
 */
export function clearBoneObjects() {
  boneObjects.clear()
}

/**
 * Check if a bone object is available without emitting warnings.
 * Used by waitForSkeleton() polling to silently probe readiness.
 */
export function isBoneObjectReady(boneName: string): boolean {
  return boneObjects.has(boneName)
}

/**
 * True when both the skeleton metadata AND the Three.js bone-object map are
 * populated with at least one bone. Does not depend on any specific bone name
 * (avoids breakage when the GLB uses a mixamorig prefix or other naming scheme).
 */
export function isSkeletonReady(): boolean {
  return activeSkeleton !== null &&
    activeSkeleton.boneNames.length > 0 &&
    boneObjects.size > 0
}

/**
 * Reset all skeleton state (activeSkeleton + boneObjects).
 * Call this when the Skeleton component unmounts so that subsequent
 * waitForSkeleton() calls correctly wait for the new instance.
 */
export function resetSkeleton(): void {
  activeSkeleton = null
  boneObjects.clear()
}

// Export types for backward compatibility
export type Joint = SkeletonBone

// Legacy export (not used anymore but kept for compatibility during migration)
export const BipedalSkeletonV1 = null
