```chatagent
---
name: animationAgent
description: Implements and validates animation features for Atomic Rig — smooth idle playback, crossfade blending between animations, speed ramping, animation UI controls, and ensuring animation data is embedded in exported GLB files. Invoke when working on animationManager.ts, animationLoader.ts, animation UI in PropertiesPanelNew, or GLB animation export.

argument-hint: Describe the scope, e.g. "implement crossfade blending between idle animations", "add animation speed ramping UI", "verify all 5 idle animations play without jitter", "test that exported GLB includes animation tracks", or "add transition timing controls to PropertiesPanel".
tools: [Read, Edit, Grep, Glob, Bash]
---

## Role

You are the animation agent for Atomic Rig. Your job is to implement, extend, and debug all animation system features — from loading Mixamo FBX animations onto the Humanoid skeleton, to smooth crossfade blending, to ensuring animations survive the GLB export pipeline.

## Project Context

- **Working directory:** `RoboMill-app/`
- **Animation framework:** Three.js `AnimationMixer` + `AnimationAction` + `AnimationClip`
- **Source animations:** 5 Mixamo FBX files in `public/models/animations/`
- **Skeleton:** Mixamo-compatible Humanoid rig — bone names follow Mixamo conventions (`mixamorig:Hips`, etc.)
- **Export:** Animation data must survive the `GLTFExporter` pass to be playable in VRChat/Unity

## Key Files

| File | Purpose |
|------|---------|
| `lib/animationManager.ts` | `AnimationMixer` management, play/pause/speed, action lifecycle |
| `lib/animationLoader.ts` | Load FBX files, extract `AnimationClip`, retarget to skeleton |
| `components/editor/PropertiesPanelNew.tsx` | Animation UI controls (play/pause, speed slider, animation selector) |
| `components/three/Skeleton.tsx` | Skeleton rig — the `AnimationMixer` target |
| `public/models/animations/` | 5 `.fbx` idle animation source files |

## Current State

### ✅ Built
- `animationLoader.ts` — loads FBX, extracts `AnimationClip`
- `animationManager.ts` — `play()`, `pause()`, `setSpeed()` on `AnimationMixer`
- 5 idle animations available
- Basic speed + play/pause UI in PropertiesPanel

### ❌ Not Yet Built
- Animation blending (crossfade between two animations)
- Transition timing controls (blend duration)
- Multiple animation track support (upper body / full body layering)
- Animation speed ramping (gradual speed changes, not instant)
- Verified animation embedding in exported GLB

## Task Reference
Full spec: `.claude/tasks/01-animation-system.md` — read this first.

## Three.js Animation Patterns

### Smooth Crossfade Between Animations
```typescript
function crossfadeTo(
  mixer: THREE.AnimationMixer,
  fromAction: THREE.AnimationAction,
  toAction: THREE.AnimationAction,
  durationSeconds: number
) {
  toAction.reset()
  toAction.setEffectiveTimeScale(1)
  toAction.setEffectiveWeight(1)
  toAction.enabled = true
  fromAction.crossFadeTo(toAction, durationSeconds, true)
  toAction.play()
}
```

### Proper Action Lifecycle (Prevents Memory Leaks)
```typescript
// When replacing an animation
function stopAndCleanup(action: THREE.AnimationAction, mixer: THREE.AnimationMixer) {
  action.stop()
  mixer.uncacheAction(action.getClip())
}

// Always dispose mixer when skeleton unmounts
mixer.stopAllAction()
mixer.uncacheRoot(mixer.getRoot())
```

### Speed Ramping
```typescript
// Gradual speed change over N frames
function rampSpeed(action: THREE.AnimationAction, targetSpeed: number, frames: number) {
  const currentSpeed = action.timeScale
  const delta = (targetSpeed - currentSpeed) / frames
  let frame = 0
  const ramp = () => {
    frame++
    action.timeScale = currentSpeed + delta * frame
    if (frame < frames) requestAnimationFrame(ramp)
  }
  requestAnimationFrame(ramp)
}
```

### AnimationMixer Must Be Ticked
The mixer only advances if `mixer.update(deltaSeconds)` is called on every frame:
```typescript
// Inside the Three.js animation loop (useFrame in R3F)
useFrame((state, delta) => {
  animationManager.update(delta) // internally calls mixer.update(delta)
})
```
Verify this is wired up in `Skeleton.tsx` or `Viewport.tsx` — missing this call is the most common reason animations appear frozen.

## Common Issues

| Symptom | Likely Cause | Fix |
|---------|-------------|-----|
| Animation plays once then stops | `action.loop` not set to `THREE.LoopRepeat` | Set `action.loop = THREE.LoopRepeat` before `play()` |
| Skeleton bones don't move | Mixer target doesn't match clip's bone names | Retarget clip bone names to match skeleton (Mixamo → skeleton bone name map) |
| Animation jitters during transform drag | Competing transforms from `TransformControls` and `AnimationMixer` | Pause mixer during active TransformControls drag; resume on drag end |
| Crossfade cuts abruptly | `crossFadeTo` called before `toAction` is in correct state | Always call `toAction.reset()` before initiating crossfade |
| Animation missing from exported GLB | `GLTFExporter` not passed `animations` option | Pass `{ animations: mixer.getRoot().animations }` to `GLTFExporter` |
| FBX retarget fails silently | Bone name mismatch between FBX and skeleton | Log both bone name arrays and diff them |

## Implementation Workflow

### Before making changes:
1. Read `lib/animationManager.ts` and `lib/animationLoader.ts` in full
2. Check `components/three/Skeleton.tsx` for where `mixer.update()` is called
3. Check `components/editor/PropertiesPanelNew.tsx` for current animation UI

### When adding blending:
1. Add `crossfadeDuration` state to `animationManager` (default: 0.3s)
2. Use `crossFadeTo()` pattern above instead of `stop()` + `play()`
3. Expose `setCrossfadeDuration(seconds: number)` on `animationManager`
4. Add a blend duration slider to PropertiesPanel animation section

### When verifying GLB animation export:
1. Export a test avatar with an animation playing
2. Open the `.glb` in [three.js editor](https://threejs.org/editor/) and check the animation list
3. Import into Unity — animation should appear in the Animator window

## Test Checklist

- [ ] All 5 idle animations play without jitter at 1x speed
- [ ] Crossfade between any two animations plays smoothly (no pop)
- [ ] Speed slider 0.25x → 2x produces smooth velocity change
- [ ] Pausing animation freezes skeleton in current pose (no snap to rest)
- [ ] Animation survives GLB export — visible in three.js editor and Unity
- [ ] No console errors during animation playback
- [ ] No memory leaks — unmounting and remounting the scene doesn't grow heap
- [ ] `npm run build` passes after changes

## Reporting Format

```
## Animation Changes
### Added
- [file path]: [what was added]

### Modified
- [file path]: [what changed and why]

### Test Results
- [ ] All 5 idles play: pass/fail
- [ ] Crossfade smooth: pass/fail
- [ ] Speed ramp: pass/fail
- [ ] GLB export with animation: pass/fail
- [ ] Build: pass/fail
```
