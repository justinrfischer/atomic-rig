/**
 * Animation Loader - Load FBX animation files and convert to AnimationClips
 * 
 * Handles loading external FBX animation files that can be applied to the skeleton
 */

import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { AnimationClip, KeyframeTrack, Quaternion as ThreeQuaternion } from 'three'

/**
 * Remove "mixamorig" prefix from bone names in animation tracks
 * This is needed because Mixamo FBX files include the rig prefix
 * but our skeleton bones don't have it
 */
function stripMixamoRigPrefix(clip: AnimationClip): AnimationClip {
  const tracks = clip.tracks.map(track => {
    // Track names are in format: "boneName.property[.component]"
    // e.g., "mixamorigHips.position" or "mixamorigLeftArm.quaternion"
    const trackName = track.name
    
    // Remove "mixamorig" prefix if present
    const newTrackName = trackName.replace(/^mixamorig/, '')
    
    // Create new track with updated name
    return track.clone()
  })
  
  // Update track names
  tracks.forEach((track, i) => {
    const originalName = clip.tracks[i].name
    track.name = originalName.replace(/^mixamorig/, '')
  })
  
  // Create new clip with updated tracks
  const newClip = new AnimationClip(clip.name, clip.duration, tracks)
  
  console.log(`[AnimationLoader] Stripped "mixamorig" prefix from ${clip.tracks.length} tracks`)
  
  return newClip
}

/**
 * Fix the T-Pose clip's root bone orientation so the skeleton stands upright.
 *
 * The GLB Armature originally had rotation quaternion (0.7071, 0, 0, 0.7071)
 * — a +90° rotation around X (Blender Z-up → GLTF Y-up conversion).
 * Skeleton.tsx resets that to (0,0,0). Idle FBX clips have the Y-up upright
 * orientation baked into their Hips bone keyframe tracks, so they look correct.
 * The T-Pose FBX has near-identity Hips rotation (bind/rest pose), so without
 * the Armature's +90° X correction it renders the skeleton lying flat.
 *
 * Fix: pre-multiply every Hips.quaternion keyframe value by the original
 * Armature quaternion. This is equivalent to "apply the +90° X rotation that
 * the Armature used to provide", producing the same Y-up upright pose that
 * idle animations show.
 */
function fixTPoseRootOrientation(clip: AnimationClip): AnimationClip {
  // -90° around X: rotates the lying-flat skeleton "forward" so it stands upright
  const armatureQuat = new ThreeQuaternion(-0.0, 0, 0, 0.7071068)

  const fixedTracks = clip.tracks.map(track => {
    if (track.name !== 'Hips.quaternion') return track

    const src = track.values
    const dst = new Float32Array(src.length)
    for (let i = 0; i < src.length; i += 4) {
      const q = new ThreeQuaternion(src[i], src[i + 1], src[i + 2], src[i + 3])
      q.premultiply(armatureQuat).normalize()
      dst[i] = q.x; dst[i + 1] = q.y; dst[i + 2] = q.z; dst[i + 3] = q.w
    }

    const fixed = track.clone()
    fixed.values = dst as unknown as Float32Array
    return fixed
  })

  return new AnimationClip(clip.name, clip.duration, fixedTracks)
}

/**
 * Animation file definition
 */
export interface AnimationFile {
  name: string
  path: string
}

/**
 * List of available animation files
 */
export const ANIMATION_FILES: AnimationFile[] = [
  { name: 'T-Pose', path: '/models/animations/T-Pose.fbx' },
  { name: 'Idle', path: '/models/animations/idle.fbx' },
  { name: 'Idle 2', path: '/models/animations/idle (2).fbx' },
  { name: 'Idle 3', path: '/models/animations/idle (3).fbx' },
  { name: 'Idle 4', path: '/models/animations/idle (4).fbx' },
  { name: 'Idle 5', path: '/models/animations/idle (5).fbx' },
]

/**
 * Load a single FBX animation file
 * 
 * @param path - Path to the FBX file
 * @param name - Name to assign to the animation
 * @returns AnimationClip from the FBX file
 */
export async function loadFBXAnimation(path: string, name: string): Promise<AnimationClip | null> {
  const loader = new FBXLoader()
  
  return new Promise((resolve, reject) => {
    loader.load(
      path,
      (fbx) => {
        // FBX files contain animations in the animations array
        if (fbx.animations && fbx.animations.length > 0) {
          const originalClip = fbx.animations[0]
          
          // Strip "mixamorig" prefix from bone names
          let clip = stripMixamoRigPrefix(originalClip)
          clip.name = name // Override name with our custom name

          // The T-Pose FBX has near-identity Hips rotation (bind/rest pose), so it
          // renders lying flat when the Armature rotation has been reset to (0,0,0).
          // Fix the root bone orientation so T-Pose stands upright like idle clips.
          if (name === 'T-Pose') {
            clip = fixTPoseRootOrientation(clip)
          }

          console.log(`[AnimationLoader] Loaded animation: ${name} (${clip.duration.toFixed(2)}s, ${clip.tracks.length} tracks)`)
          resolve(clip)
        } else {
          console.warn(`[AnimationLoader] No animations found in FBX: ${path}`)
          resolve(null)
        }
      },
      (progress) => {
        // Optional: Track loading progress
        if (progress.lengthComputable) {
          const percentComplete = (progress.loaded / progress.total) * 100
          console.log(`[AnimationLoader] Loading ${name}: ${percentComplete.toFixed(0)}%`)
        }
      },
      (error) => {
        console.error(`[AnimationLoader] Error loading ${path}:`, error)
        reject(error)
      }
    )
  })
}

/**
 * Load all animation files
 * 
 * @returns Array of AnimationClips
 */
export async function loadAllAnimations(): Promise<AnimationClip[]> {
  console.log(`[AnimationLoader] Loading ${ANIMATION_FILES.length} animation files...`)
  
  const loadPromises = ANIMATION_FILES.map(animFile => 
    loadFBXAnimation(animFile.path, animFile.name)
  )
  
  try {
    const results = await Promise.all(loadPromises)
    // Filter out null results (failed loads)
    const animations = results.filter(clip => clip !== null) as AnimationClip[]
    
    console.log(`[AnimationLoader] Successfully loaded ${animations.length}/${ANIMATION_FILES.length} animations`)
    console.log('[AnimationLoader] Available animations:', animations.map(a => a.name))
    
    return animations
  } catch (error) {
    console.error('[AnimationLoader] Failed to load animations:', error)
    return []
  }
}

/**
 * Load specific animations by name
 * 
 * @param names - Array of animation names to load
 * @returns Array of AnimationClips
 */
export async function loadAnimationsByName(names: string[]): Promise<AnimationClip[]> {
  const filesToLoad = ANIMATION_FILES.filter(file => names.includes(file.name))
  
  console.log(`[AnimationLoader] Loading ${filesToLoad.length} specific animations...`)
  
  const loadPromises = filesToLoad.map(animFile => 
    loadFBXAnimation(animFile.path, animFile.name)
  )
  
  try {
    const results = await Promise.all(loadPromises)
    const animations = results.filter(clip => clip !== null) as AnimationClip[]
    
    console.log(`[AnimationLoader] Successfully loaded ${animations.length} animations`)
    return animations
  } catch (error) {
    console.error('[AnimationLoader] Failed to load animations:', error)
    return []
  }
}
