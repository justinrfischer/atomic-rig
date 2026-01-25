/**
 * Skeleton Loader - Parse and extract skeleton data from GLB files
 * 
 * Loads skeleton meshes and extracts bone positions and hierarchy
 */

import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Bone, Vector3, Quaternion, Matrix4 } from 'three'

export interface SkeletonBone {
  name: string
  position: Vector3  // World position
  quaternion: Quaternion
  parent: string | null
  children: string[]
}

export interface SkeletonData {
  bones: Record<string, SkeletonBone>
  boneNames: string[]
  rootBone: string | null
  meshUrl: string
}

/**
 * Load skeleton from GLB file
 */
export async function loadSkeletonFromGLB(url: string): Promise<SkeletonData> {
  const loader = new GLTFLoader()
  
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const bones: Record<string, SkeletonBone> = {}
        const boneNames: string[] = []
        let rootBone: string | null = null
        
        console.log('[SkeletonLoader] GLTF loaded, analyzing scene...')
        console.log('[SkeletonLoader] Scene children:', gltf.scene.children)
        
        // Log all objects in the scene
        let objectCount = 0
        gltf.scene.traverse((object: any) => {
          objectCount++
          console.log(`[SkeletonLoader] Object ${objectCount}:`, object.type, object.name, 'isBone:', object.isBone, 'isSkinnedMesh:', object.isSkinnedMesh)
        })
        
        // Find skeleton - check for SkinnedMesh first (Mixamo exports)
        let foundSkeleton = false
        gltf.scene.traverse((object: any) => {
          if (object.isSkinnedMesh && object.skeleton) {
            foundSkeleton = true
            const skeleton = object.skeleton
            
            // Process each bone in the skeleton
            skeleton.bones.forEach((bone: Bone) => {
              // Get world position
              const worldPos = new Vector3()
              bone.getWorldPosition(worldPos)
              
              const worldQuat = new Quaternion()
              bone.getWorldQuaternion(worldQuat)
              
              // Get parent bone name
              let parentName: string | null = null
              if (bone.parent && bone.parent instanceof Bone) {
                parentName = bone.parent.name
              }
              
              // Get children bone names
              const childrenNames: string[] = []
              bone.children.forEach(child => {
                if (child instanceof Bone) {
                  childrenNames.push(child.name)
                }
              })
              
              // Store bone data
              bones[bone.name] = {
                name: bone.name,
                position: worldPos.clone(),
                quaternion: worldQuat.clone(),
                parent: parentName,
                children: childrenNames
              }
              
              boneNames.push(bone.name)
              
              // Root bone has no parent or parent is not a Bone
              if (!parentName) {
                rootBone = bone.name
              }
            })
          }
        })
        
        // Fallback: Look for Armature and treat all children as bones (common in exported GLBs)
        if (!foundSkeleton) {
          console.log('[SkeletonLoader] No SkinnedMesh found, looking for Armature structure...')
          gltf.scene.traverse((object) => {
            // Look for "Armature" object or similar parent container
            if (object.name === 'Armature' || object.type === 'Object3D') {
              object.traverse((child) => {
                // Skip the Armature itself and Scene
                if (child === object || child.type === 'Group' || child.type === 'Scene') {
                  return
                }
                
                // Treat all children of Armature as bones
                const bone = child
                
                // Get world position
                const worldPos = new Vector3()
                bone.getWorldPosition(worldPos)
                
                const worldQuat = new Quaternion()
                bone.getWorldQuaternion(worldQuat)
                
                // Get parent bone name (skip Armature parent)
                let parentName: string | null = null
                if (bone.parent && bone.parent.name !== 'Armature' && bone.parent.name !== 'Scene') {
                  parentName = bone.parent.name
                }
                
                // Get children bone names
                const childrenNames: string[] = []
                bone.children.forEach(c => {
                  if (c.type === 'Object3D' && c.name && c.name !== 'Scene') {
                    childrenNames.push(c.name)
                  }
                })
                
                // Store bone data (avoid duplicates)
                if (bone.name && bone.name !== 'Armature' && bone.name !== 'Scene' && !bones[bone.name]) {
                  bones[bone.name] = {
                    name: bone.name,
                    position: worldPos.clone(),
                    quaternion: worldQuat.clone(),
                    parent: parentName,
                    children: childrenNames
                  }
                  
                  boneNames.push(bone.name)
                  
                  // Root bone has no parent (or parent is Armature)
                  if (!parentName) {
                    rootBone = bone.name
                  }
                }
              })
              foundSkeleton = true
            }
          })
        }
        
        // Fallback 2: Look for bones directly in scene hierarchy
        if (!foundSkeleton) {
          gltf.scene.traverse((object) => {
            if (object instanceof Bone) {
              const bone = object as Bone
              
              // Get world position
              const worldPos = new Vector3()
              bone.getWorldPosition(worldPos)
              
              const worldQuat = new Quaternion()
              bone.getWorldQuaternion(worldQuat)
              
              // Get parent bone name
              let parentName: string | null = null
              if (bone.parent && bone.parent instanceof Bone) {
                parentName = bone.parent.name
              }
              
              // Get children bone names
              const childrenNames: string[] = []
              bone.children.forEach(child => {
                if (child instanceof Bone) {
                  childrenNames.push(child.name)
                }
              })
              
              // Store bone data
              bones[bone.name] = {
                name: bone.name,
                position: worldPos.clone(),
                quaternion: worldQuat.clone(),
                parent: parentName,
                children: childrenNames
              }
              
              boneNames.push(bone.name)
              
              // Root bone has no parent
              if (!parentName) {
                rootBone = bone.name
              }
            }
          })
        }
        
        console.log(`[SkeletonLoader] Loaded ${boneNames.length} bones from ${url}`)
        console.log('[SkeletonLoader] Root bone:', rootBone)
        console.log('[SkeletonLoader] All bones:', boneNames.slice(0, 10), boneNames.length > 10 ? `...and ${boneNames.length - 10} more` : '')
        
        resolve({
          bones,
          boneNames,
          rootBone,
          meshUrl: url
        })
      },
      undefined,
      (error) => {
        console.error('[SkeletonLoader] Error loading skeleton:', error)
        reject(error)
      }
    )
  })
}

/**
 * Get bone by name
 */
export function getBone(skeletonData: SkeletonData, boneName: string): SkeletonBone | null {
  return skeletonData.bones[boneName] || null
}

/**
 * Get all bone names
 */
export function getAllBoneNames(skeletonData: SkeletonData): string[] {
  return skeletonData.boneNames
}

/**
 * Check if bone exists
 */
export function hasBone(skeletonData: SkeletonData, boneName: string): boolean {
  return boneName in skeletonData.bones
}
