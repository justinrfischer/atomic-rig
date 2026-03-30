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

// Name of the animation that was playing before blending to the placement pose.
// Null means we are not currently in a placement-pose blend.
let savedAnimationName: string | null = null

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
  // Clamp speed to reasonable range (0 = fully stopped)
  const clampedSpeed = Math.max(0, Math.min(3.0, speed))
  state.playbackSpeed = clampedSpeed

  // Update current action if playing
  if (state.currentAction) {
    state.currentAction.timeScale = clampedSpeed
  }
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
 * Blend from the current animation into the T-Pose ("placement pose").
 * Saves the current animation name so blendBackFromPlacementPose can restore it.
 * Safe to call while already in T-Pose (no-op).
 *
 * The T-Pose clip's Hips bone orientation is corrected at load time in
 * animationLoader.ts so the skeleton stands upright during placement.
 *
 * @param fadeTime - Crossfade duration in seconds (default 0.35)
 */
export function blendToPlacementPose(fadeTime: number = 0.35): void {
  if (!state.mixer) return
  if (state.currentAnimationName === 'T-Pose') return // already there

  savedAnimationName = state.currentAnimationName
  console.log('[AnimMgr] blendToPlacementPose — savedAnimationName =', savedAnimationName)
  playAnimation('T-Pose', fadeTime)
}

/**
 * Blend back from T-Pose to the animation that was playing before
 * blendToPlacementPose was called.  The saved animation is NOT reset —
 * its time has been advancing in the background at weight 0, so it resumes
 * exactly where it would have been had it kept playing.
 * Safe to call when not in a blend (no-op if nothing was saved).
 *
 * @param fadeTime - Crossfade duration in seconds (default 0.35)
 */
export function blendBackFromPlacementPose(fadeTime: number = 0.35): void {
  if (!state.mixer) return

  const targetName = savedAnimationName
  savedAnimationName = null

  console.log('[AnimMgr] blendBackFromPlacementPose — targetName =', targetName,
    '| currentAnimName =', state.currentAnimationName,
    '| currentAction =', state.currentAction?.getClip().name ?? 'null')

  if (!targetName) {
    // Nothing was playing before — just stop the T-Pose cleanly
    if (state.currentAction) {
      state.currentAction.fadeOut(fadeTime)
    }
    return
  }

  const targetAction = state.actions.get(targetName)
  if (!targetAction) {
    // Fallback: normal play (resets time, but better than nothing)
    playAnimation(targetName, fadeTime)
    return
  }

  console.log('[AnimMgr] targetAction state — weight:', targetAction.weight,
    '| enabled:', targetAction.enabled,
    '| isRunning:', targetAction.isRunning(),
    '| paused:', targetAction.paused,
    '| timeScale:', targetAction.timeScale)

  // Three.js auto-sets enabled=false when a fadeOut completes (weight hits 0).
  // _updateWeight short-circuits to 0 when enabled=false, so weight/interpolant
  // changes are invisible until enabled is restored. Must set it BEFORE anything else.
  // setEffectiveWeight reads this.enabled — if false, it writes _effectiveWeight=0.
  targetAction.enabled = true          // MUST come first
  targetAction.paused = false
  targetAction.setLoop(2201, Infinity)
  targetAction.timeScale = state.playbackSpeed
  targetAction.setEffectiveWeight(1)   // now enabled=true so _effectiveWeight=1 too
  if (!targetAction.isRunning()) targetAction.play()

  // crossFadeTo fades out T-Pose and schedules idle's interpolant from 0→1
  if (state.currentAction && state.currentAction !== targetAction) {
    state.currentAction.crossFadeTo(targetAction, fadeTime, false)
  }

  console.log('[AnimMgr] after setup — weight:', targetAction.weight,
    '| enabled:', targetAction.enabled,
    '| isRunning:', targetAction.isRunning())

  state.currentAction = targetAction
  state.currentAnimationName = targetName
  state.isPlaying = true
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
  savedAnimationName = null

  console.log('[AnimationManager] Disposed')
}
