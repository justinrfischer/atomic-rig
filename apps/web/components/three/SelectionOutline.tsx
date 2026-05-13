'use client'

import { useMemo } from 'react'
import { Color, Mesh, type Object3D } from 'three'
import { EffectComposer, Outline } from '@react-three/postprocessing'
import { BlendFunction } from 'postprocessing'
import { useAvatarStore } from '@/lib/avatarStore'
import { useSelectionRegistry } from './selectionRegistry'
import { SELECTION_CONFIG } from '@/lib/selectionConfig'

// Convert a CSS hex string to the numeric form expected by OutlineEffect
function toColorNum(hex: string): number {
  return new Color(hex).getHex()
}

// postprocessing's OutlineEffect uses Three.js layers: it calls
// object.layers.enable(selectionLayer) on each selected object, then renders
// only that layer to the mask buffer. Groups have no geometry, so only Mesh
// children produce mask pixels. We must traverse groups and collect their meshes.
function collectMeshes(groups: Object3D[]): Mesh[] {
  const meshes: Mesh[] = []
  for (const group of groups) {
    group.traverse((child) => {
      if (child instanceof Mesh) meshes.push(child)
    })
  }
  return meshes
}

// Avoids the stateful Selection/Select context from @react-three/postprocessing
// which causes infinite re-renders (children React elements in useEffect deps).
function PrimaryOutline() {
  const registry = useSelectionRegistry()
  const selectedInstanceId = useAvatarStore((s) => s.selectedInstanceId)

  const primaryMeshes = useMemo(() => {
    if (!selectedInstanceId) return []
    return collectMeshes(registry.getObjects(new Set([selectedInstanceId])))
  }, [registry, selectedInstanceId])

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
  const selectedInstanceId = useAvatarStore((s) => s.selectedInstanceId)
  const selectedInstanceIds = useAvatarStore((s) => s.selectedInstanceIds)

  const secondaryMeshes = useMemo(() => {
    const secondaryIds = new Set(selectedInstanceIds)
    if (selectedInstanceId) secondaryIds.delete(selectedInstanceId)
    return collectMeshes(registry.getObjects(secondaryIds))
  }, [registry, selectedInstanceId, selectedInstanceIds])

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
