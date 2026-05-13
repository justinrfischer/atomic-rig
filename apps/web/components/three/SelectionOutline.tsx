'use client'

import { useMemo } from 'react'
import { Color } from 'three'
import { EffectComposer, Outline } from '@react-three/postprocessing'
import { BlendFunction } from 'postprocessing'
import { useAvatarStore } from '@/lib/avatarStore'
import { useSelectionRegistry } from './selectionRegistry'
import { SELECTION_CONFIG } from '@/lib/selectionConfig'

// Convert a CSS hex string to the numeric form expected by OutlineEffect
function toColorNum(hex: string): number {
  return new Color(hex).getHex()
}

function SecondaryOutline() {
  const registry = useSelectionRegistry()
  const selectedInstanceId = useAvatarStore((s) => s.selectedInstanceId)
  const selectedInstanceIds = useAvatarStore((s) => s.selectedInstanceIds)

  const secondaryObjects = useMemo(() => {
    const secondaryIds = new Set(selectedInstanceIds)
    if (selectedInstanceId) secondaryIds.delete(selectedInstanceId)
    return registry.getObjects(secondaryIds)
  }, [registry, selectedInstanceId, selectedInstanceIds])

  if (secondaryObjects.length === 0) return null

  return (
    <Outline
      selection={secondaryObjects}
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
      <Outline
        visibleEdgeColor={toColorNum(SELECTION_CONFIG.primary.color)}
        hiddenEdgeColor={toColorNum('#1a3d6b')}
        edgeStrength={3}
        blur={false}
        xRay={false}
        blendFunction={BlendFunction.ALPHA}
      />
      <SecondaryOutline />
    </EffectComposer>
  )
}
