'use client'

import { useEffect, useMemo, useReducer } from 'react'
import { Color, Mesh, type Object3D } from 'three'
import { EffectComposer, Outline } from '@react-three/postprocessing'
import { BlendFunction } from 'postprocessing'
import { useAvatarStore } from '@/lib/avatarStore'
import { useSelectionRegistry } from './selectionRegistry'
import { SELECTION_CONFIG } from '@/lib/selectionConfig'

function toColorNum(hex: string): number {
  return new Color(hex).getHex()
}

// postprocessing OutlineEffect uses Three.js layers (object.layers.enable(selectionLayer))
// so only Mesh objects produce mask pixels — Groups have no geometry.
function collectMeshes(groups: Object3D[]): Mesh[] {
  const meshes: Mesh[] = []
  for (const group of groups) {
    group.traverse((child) => {
      if (child instanceof Mesh) meshes.push(child)
    })
  }
  return meshes
}

// tick forces useMemo to recompute when a TransformableBit registers/unregisters.
// Registration happens in a useEffect (after render), so selectedInstanceId can be
// set before the group is in the registry. subscribe() bridges that gap.
function useTick(registry: ReturnType<typeof useSelectionRegistry>) {
  const [tick, bump] = useReducer((n: number) => n + 1, 0)
  useEffect(() => registry.subscribe(bump), [registry])
  return tick
}

function PrimaryOutline() {
  const registry = useSelectionRegistry()
  const tick = useTick(registry)
  const selectedInstanceId = useAvatarStore((s) => s.selectedInstanceId)

  const primaryMeshes = useMemo(() => {
    if (!selectedInstanceId) return []
    return collectMeshes(registry.getObjects(new Set([selectedInstanceId])))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registry, selectedInstanceId, tick])

  if (primaryMeshes.length === 0) return null

  return (
    <Outline
      selection={primaryMeshes}
      visibleEdgeColor={toColorNum(SELECTION_CONFIG.primary.color)}
      hiddenEdgeColor={toColorNum('#1a3d6b')}
      edgeStrength={3}
      blur={false}
      xRay={false}
      blendFunction={BlendFunction.ALPHA}
    />
  )
}

function SecondaryOutline() {
  const registry = useSelectionRegistry()
  const tick = useTick(registry)
  const selectedInstanceId = useAvatarStore((s) => s.selectedInstanceId)
  const selectedInstanceIds = useAvatarStore((s) => s.selectedInstanceIds)

  const secondaryMeshes = useMemo(() => {
    const secondaryIds = new Set(selectedInstanceIds)
    if (selectedInstanceId) secondaryIds.delete(selectedInstanceId)
    return collectMeshes(registry.getObjects(secondaryIds))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registry, selectedInstanceId, selectedInstanceIds, tick])

  if (secondaryMeshes.length === 0) return null

  return (
    <Outline
      selection={secondaryMeshes}
      visibleEdgeColor={toColorNum(SELECTION_CONFIG.secondary.color)}
      hiddenEdgeColor={toColorNum(SELECTION_CONFIG.secondary.color)}
      edgeStrength={2}
      blur={false}
      xRay={false}
      blendFunction={BlendFunction.ALPHA}
    />
  )
}

export function SelectionOutline() {
  return (
    <EffectComposer multisampling={4}>
      <PrimaryOutline />
      <SecondaryOutline />
    </EffectComposer>
  )
}
