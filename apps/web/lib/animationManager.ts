/**
 * Animation Manager - Manage skeleton animation playback
 * 
 * Handles Three.js AnimationMixer and AnimationActions for skeleton animations
 */

import { AnimationMixer, AnimationClip, AnimationAction } from 'three'

/**
 * Animation manager state
 */
interface AnimationManagerState {
  mixer: AnimationMixer | null
  animations: AnimationClip[]
  actions: Map<string, AnimationAction>
  currentAction: AnimationAction | null
  currentAnimationName: string | null
  isPlaying: boolean
  playbackSpeed: number
}

// Global state
let state: AnimationManagerState = {
  mixer: null,
  animations: [],
  actions: new Map(),
  currentAction: null,
  currentAnimationName: null,
  isPlaying: false,
  playbackSpeed: 1.0
}

/**
 * Initialize animation mixer with skeleton and animations
 * Call this once after skeleton is loaded
 * 
 * @param root - The root Object3D (can be SkinnedMesh, Armature, or scene root)
 * @param animations - Array of AnimationClip objects
 * @returns True if initialization successful
 */
export function initAnimationMixer(
  root: any,
  animations: AnimationClip[]
): boolean {
  try {
    // Clean up existing mixer if any
    if (state.mixer) {
      state.mixer.stopAllAction()
      state.mixer.uncacheRoot(state.mixer.getRoot())
    }

    // Create new mixer with the root object
    state.mixer = new AnimationMixer(root)
    state.animations = animations
    state.actions.clear()

    // Create animation actions for each clip
    animations.forEach((clip) => {
      if (state.mixer) {
        const action = state.mixer.clipAction(clip)
        state.actions.set(clip.name, action)
        console.log(`[AnimationManager] Created action for: ${clip.name}`)
      }
    })

    console.log(`[AnimationManager] Initialized with ${animations.length} animations`)
    console.log('[AnimationManager] Available animations:', animations.map(a => a.name))
    console.log('[AnimationManager] Mixer root:', root.name || root.type)

    return true
  } catch (error) {
    console.error('[AnimationManager] Failed to initialize:', error)
    return false
  }
}

/**
 * Play specific animation by name
 * 
 * @param animationName - Name of the animation to play
 * @param fadeIn - Fade in duration in seconds (default: 0.2)
 * @returns True if animation started successfully
 */
export function playAnimation(animationName: string, fadeIn: number = 0.2): boolean {
  if (!state.mixer) {
    console.warn('[AnimationManager] Mixer not initialized')
    return false
  }

  const action = state.actions.get(animationName)
  if (!action) {
    console.warn(`[AnimationManager] Animation not found: ${animationName}`)
    return false
  }

  try {
    // Fade out current animation if any
    if (state.currentAction && state.currentAction !== action) {
      state.currentAction.fadeOut(fadeIn)
    }

    // Reset and play new animation
    action.reset()
    action.fadeIn(fadeIn)
    action.setLoop(2201, Infinity) // LoopRepeat, Infinity
    action.timeScale = state.playbackSpeed
    action.play()

    state.currentAction = action
    state.currentAnimationName = animationName
    state.isPlaying = true

    console.log(`[AnimationManager] Playing animation: ${animationName}`)
    return true
  } catch (error) {
    console.error(`[AnimationManager] Failed to play animation ${animationName}:`, error)
    return false
  }
}

/**
 * Stop current animation
 */
export function stopAnimation(): void {
  if (state.currentAction) {
    state.currentAction.stop()
    state.isPlaying = false
    state.currentAction = null
    state.currentAnimationName = null
    console.log('[AnimationManager] Animation stopped')
  }
}

/**
 * Pause current animation
 */
export function pauseAnimation(): void {
  if (state.currentAction && state.isPlaying) {
    state.currentAction.paused = true
    state.isPlaying = false
    console.log('[AnimationManager] Animation paused')
  }
}

/**
 * Resume paused animation
 */
export function resumeAnimation(): void {
  if (state.currentAction && !state.isPlaying) {
    state.currentAction.paused = false
    state.isPlaying = true
    console.log('[AnimationManager] Animation resumed')
  }
}

/**
 * Update animation mixer
 * Call this every frame in the render loop
 * 
 * @param delta - Time elapsed since last frame in seconds
 */
export function updateAnimation(delta: number): void {
  if (state.mixer) {
    state.mixer.update(delta)
  }
}

/**
 * Set animation playback speed
 * 
 * @param speed - Playback speed multiplier (0.5 = half speed, 2.0 = double speed)
 */
export function setPlaybackSpeed(speed: number): void {
  // Clamp speed to reasonable range
  const clampedSpeed = Math.max(0.1, Math.min(3.0, speed))
  state.playbackSpeed = clampedSpeed

  // Update current action if playing
  if (state.currentAction) {
    state.currentAction.timeScale = clampedSpeed
  }

  console.log(`[AnimationManager] Playback speed set to: ${clampedSpeed}x`)
}

/**
 * Get list of available animation names
 * 
 * @returns Array of animation names
 */
export function getAvailableAnimations(): string[] {
  return state.animations.map(a => a.name)
}

/**
 * Get current playing animation name
 * 
 * @returns Current animation name or null if none playing
 */
export function getCurrentAnimation(): string | null {
  return state.currentAnimationName
}

/**
 * Check if animation is currently playing
 * 
 * @returns True if animation is playing
 */
export function isPlaying(): boolean {
  return state.isPlaying
}

/**
 * Get current playback speed
 * 
 * @returns Current playback speed multiplier
 */
export function getPlaybackSpeed(): number {
  return state.playbackSpeed
}

/**
 * Cleanup animation manager
 * Call this when disposing the skeleton
 */
export function dispose(): void {
  if (state.mixer) {
    state.mixer.stopAllAction()
    state.mixer.uncacheRoot(state.mixer.getRoot())
    state.mixer = null
  }
  
  state.actions.clear()
  state.animations = []
  state.currentAction = null
  state.currentAnimationName = null
  state.isPlaying = false
  
  console.log('[AnimationManager] Disposed')
}
