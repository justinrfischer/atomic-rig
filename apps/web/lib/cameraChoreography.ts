/**
 * Camera Choreography — scripted cinematic push for avatar capture.
 *
 * Shot design:
 *  - Starts with the camera low, below the avatar's head, looking up
 *  - Pushes in toward the head/shoulders while orbiting ~55°
 *  - Ends on a tight head-and-shoulders frame
 *
 * Pure functions, no Three.js imports beyond Vector3, so this works
 * both inside the Canvas (via R3F) and from outside tests.
 */

import { Vector3 } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'

// ---------------------------------------------------------------------------
// Easing
// ---------------------------------------------------------------------------

/** Cubic ease-in-out  0→1 */
function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

// ---------------------------------------------------------------------------
// State snapshot taken before a choreography begins
// ---------------------------------------------------------------------------

export interface ChoreoState {
  initialAzimuth: number    // radians — angle around Y axis
  initialElevation: number  // radians — angle above horizontal
  initialDistance: number   // world units from avatar centre
  avatarCenter: Vector3
}

/**
 * Snapshot the current OrbitControls state.
 * The choreography overrides the starting elevation/distance to match the
 * desired shot, but keeps the current azimuth so the orbit starts from
 * whatever angle the user was facing.
 */
export function captureChoreoState(controls: OrbitControlsImpl): ChoreoState {
  const target = controls.target.clone()
  const camPos = (controls.object as any).position.clone() as Vector3
  const offset = camPos.clone().sub(target)

  const distance = offset.length()
  const azimuth = Math.atan2(offset.x, offset.z)
  const elevation = Math.asin(Math.max(-1, Math.min(1, offset.y / distance)))

  return {
    initialAzimuth: azimuth,
    initialElevation: elevation,
    initialDistance: distance,
    avatarCenter: target,
  }
}

/**
 * Apply a choreography frame at normalised progress [0, 1].
 *
 * Shot timeline (continuous ease-in-out push):
 *  Start — camera low, looking up at the avatar body   (el = -0.20 rad, dist = far)
 *  End   — camera level, tight head-and-shoulders shot (el = +0.06 rad, dist = 50%)
 *  Orbit — sweeps from starting position to dead-front (azimuth = 0), minimum 90°.
 *          When the natural arc is < 90° the animation backs up the start azimuth so
 *          the camera STILL lands at azimuth=0 after a full quarter-turn.
 *
 * Y targets are absolute world-space values calibrated to a standard 1.8 m
 * Mixamo avatar so they are independent of wherever the user's orbit target
 * happens to be when the choreography starts.
 */
export function applyCameraChoreography(
  progress: number,
  state: ChoreoState,
  controls: OrbitControlsImpl,
): void {
  // ── Azimuth: always land dead-front (azimuth = 0), min 90° sweep ─────────

  const END_AZIMUTH = 0
  let rawDelta = END_AZIMUTH - state.initialAzimuth
  // Wrap to (-π, π] for the shortest arc
  while (rawDelta >  Math.PI) rawDelta -= 2 * Math.PI
  while (rawDelta < -Math.PI) rawDelta += 2 * Math.PI

  const MIN_ORBIT = Math.PI / 2   // 90°
  // Prefer the same direction as the natural arc; default CCW when rawDelta=0.
  const dir = rawDelta < 0 ? -1 : 1

  // If the natural arc is already ≥ 90° keep the real start.
  // Otherwise back up the start azimuth by 90° so we STILL land at azimuth=0.
  const startAzimuth = Math.abs(rawDelta) >= MIN_ORBIT
    ? state.initialAzimuth
    : END_AZIMUTH - dir * MIN_ORBIT  // = ±π/2 from front

  const TOTAL_ORBIT = END_AZIMUTH - startAzimuth  // always terminates at 0

  // ── Elevation & distance ─────────────────────────────────────────────────

  const EL_START   = -0.20                          // low angle, looking up
  const EL_END     =  0.06                          // just above eye level
  const DIST_START = state.initialDistance
  const DIST_END   = state.initialDistance * 0.50   // tight head/shoulders

  // ── Y look-target: absolute world-space, calibrated for Mixamo 1.8 m ────
  //
  // These are intentionally NOT relative to avatarCenter.y.  FocusHelper sets
  // the orbit target to the bounding-box centre (~0.9 m), so adding a fixed
  // offset to avatarCenter.y produced a look-target *above* the head, pushing
  // the head to the bottom of the final frame.
  //
  //   1.00 m = mid-torso  → body visible in wide opening shot
  //   1.50 m = upper chest / neck → head + shoulders fill the final frame
  const TARGET_Y_START = 1.00
  const TARGET_Y_END   = 1.50

  // ── Interpolate ──────────────────────────────────────────────────────────

  const t = easeInOut(progress)

  const azimuth   = startAzimuth + t * TOTAL_ORBIT
  const elevation = EL_START + t * (EL_END - EL_START)
  const dist      = DIST_START + t * (DIST_END - DIST_START)
  const targetY   = TARGET_Y_START + t * (TARGET_Y_END - TARGET_Y_START)

  // At t=1: azimuth=0 → sin(0)=0 → x = avatarCenter.x exactly.
  // Head and chest are centred in X regardless of starting position.
  const x = state.avatarCenter.x + dist * Math.cos(elevation) * Math.sin(azimuth)
  const y = targetY               + dist * Math.sin(elevation)
  const z = state.avatarCenter.z  + dist * Math.cos(elevation) * Math.cos(azimuth)

  ;(controls.object as any).position.set(x, y, z)
  controls.target.set(state.avatarCenter.x, targetY, state.avatarCenter.z)
  controls.update()
}
