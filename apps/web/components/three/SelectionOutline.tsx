'use client'

import { useContext, useEffect, useMemo, useReducer, useRef } from 'react'
import { Color, Mesh, type Object3D } from 'three'
import { EffectComposer, Outline, EffectComposerContext } from '@react-three/postprocessing'
import { BlendFunction, type OutlineEffect } from 'postprocessing'
import { useThree } from '@react-three/fiber'
import { useAvatarStore } from '@/lib/avatarStore'
import { useSelectionRegistry } from './selectionRegistry'
import { SELECTION_CONFIG } from '@/lib/selectionConfig'

const BLEND_FUNCTIONS: Record<string, BlendFunction> = {
  NORMAL: BlendFunction.NORMAL,
  SCREEN: BlendFunction.SCREEN,
  ADD: BlendFunction.ADD,
  ALPHA: BlendFunction.ALPHA,
}

function toColorNum(hex: string): number {
  return new Color(hex).getHex()
}

function collectMeshes(groups: Object3D[]): Mesh[] {
  const meshes: Mesh[] = []
  for (const group of groups) {
    group.traverse((child) => {
      if (child instanceof Mesh) meshes.push(child)
    })
  }
  return meshes
}

// Stable empty array to avoid unnecessary re-renders and selection clears
const EMPTY_MESHES: Mesh[] = []

function ComposerProbe() {
  const ctx = useContext(EffectComposerContext)
  const { scene } = useThree()
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return
    ;(window as any).__composerCtx = ctx
    ;(window as any).__scene = scene
  })
  return null
}

/** Apply meshes to an OutlineEffect's selection with the correct layer already set.
 *  r3p's Outline component sets selectionLayer AFTER selection.set(), so meshes get
 *  the wrong layer. We work around this by imperatively fixing the layer before setting. */
function applySelection(effect: OutlineEffect | null, meshes: Mesh[], layer: number) {
  if (!effect) return
  // Ensure the layer is correct before adding objects to the selection
  if (effect.selection.layer !== layer) {
    // Clear with old layer first so disable() uses the right layer
    effect.selection.clear()
    effect.selection.layer = layer
  }
  effect.selection.set(meshes)
}

export function SelectionOutline() {
  const registry = useSelectionRegistry()

  const [tick, bump] = useReducer((n: number) => n + 1, 0)
  useEffect(() => registry.subscribe(bump), [registry])

  const selectedInstanceId = useAvatarStore((s) => s.selectedInstanceId)
  const selectedInstanceIds = useAvatarStore((s) => s.selectedInstanceIds)

  const primaryRef = useRef<OutlineEffect>(null)
  const secondaryRef = useRef<OutlineEffect>(null)

  const primaryMeshes = useMemo(() => {
    if (!selectedInstanceId) return EMPTY_MESHES
    const meshes = collectMeshes(registry.getObjects(new Set([selectedInstanceId])))
    if (process.env.NODE_ENV === 'development') {
      console.log('[SelectionOutline] primaryMeshes:', meshes.length, 'for id:', selectedInstanceId)
    }
    return meshes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registry, selectedInstanceId, tick])

  const secondaryMeshes = useMemo(() => {
    const ids = new Set(selectedInstanceIds)
    if (selectedInstanceId) ids.delete(selectedInstanceId)
    if (ids.size === 0) return EMPTY_MESHES
    return collectMeshes(registry.getObjects(ids))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registry, selectedInstanceId, selectedInstanceIds, tick])

  // Imperatively apply selections with correct layers (bypasses r3p's broken ordering)
  useEffect(() => {
    applySelection(primaryRef.current, primaryMeshes, SELECTION_CONFIG.primary.selectionLayer)
  }, [primaryMeshes])

  useEffect(() => {
    applySelection(secondaryRef.current, secondaryMeshes, SELECTION_CONFIG.secondary.selectionLayer)
  }, [secondaryMeshes])

  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return
    ;(window as any).__primaryOutlineRef = primaryRef
    ;(window as any).__secondaryOutlineRef = secondaryRef
    ;(window as any).__primaryMeshes = primaryMeshes
    ;(window as any).__secondaryMeshes = secondaryMeshes
    ;(window as any).__selectionState = { selectedInstanceId, selectedInstanceIds: [...selectedInstanceIds] }
  })

  return (
    <EffectComposer multisampling={0}>
      <ComposerProbe />
      <Outline
        ref={primaryRef}
        selection={EMPTY_MESHES}
        visibleEdgeColor={toColorNum(SELECTION_CONFIG.primary.color)}
        hiddenEdgeColor={toColorNum(SELECTION_CONFIG.primary.hiddenEdgeColor)}
        edgeStrength={SELECTION_CONFIG.primary.edgeStrength}
        pulseSpeed={SELECTION_CONFIG.primary.pulseSpeed}
        blur={SELECTION_CONFIG.primary.blur}
        kernelSize={SELECTION_CONFIG.primary.kernelSize}
        xRay={SELECTION_CONFIG.primary.xRay}
        resolutionScale={SELECTION_CONFIG.primary.resolutionScale}
        multisampling={SELECTION_CONFIG.primary.multisampling}
        patternScale={SELECTION_CONFIG.primary.patternScale}
        blendFunction={BLEND_FUNCTIONS[SELECTION_CONFIG.primary.blendFunction]}
      />
      <Outline
        ref={secondaryRef}
        selection={EMPTY_MESHES}
        visibleEdgeColor={toColorNum(SELECTION_CONFIG.secondary.color)}
        hiddenEdgeColor={toColorNum(SELECTION_CONFIG.secondary.hiddenEdgeColor)}
        edgeStrength={SELECTION_CONFIG.secondary.edgeStrength}
        pulseSpeed={SELECTION_CONFIG.secondary.pulseSpeed}
        blur={SELECTION_CONFIG.secondary.blur}
        kernelSize={SELECTION_CONFIG.secondary.kernelSize}
        xRay={SELECTION_CONFIG.secondary.xRay}
        resolutionScale={SELECTION_CONFIG.secondary.resolutionScale}
        multisampling={SELECTION_CONFIG.secondary.multisampling}
        patternScale={SELECTION_CONFIG.secondary.patternScale}
        blendFunction={BLEND_FUNCTIONS[SELECTION_CONFIG.secondary.blendFunction]}
      />
    </EffectComposer>
  )
}
