'use client'

import { useRef, useEffect } from 'react'
import { TransformControls } from '@react-three/drei'
import { ThreeEvent, useThree } from '@react-three/fiber'
import { useAvatarStore, type BitInstance } from '@/lib/avatarStore'
import { getBit } from '@/lib/bitCatalog'
import { getMaterial } from '@/lib/materials'
import { getJoint, BipedalSkeletonV1 } from '@/lib/skeleton'
import BitModel from './BitModel'
import type { Group, Vector3 } from 'three'
import type { TransformControls as TransformControlsImpl } from 'three-stdlib'

interface TransformableBitProps {
  instance: BitInstance
}

export default function TransformableBit({ instance }: TransformableBitProps) {
  const groupRef = useRef<Group>(null)
  const transformRef = useRef<TransformControlsImpl>(null)
  const { scene } = useThree()
  
  const selectedInstanceId = useAvatarStore((state) => state.selectedInstanceId)
  const transformMode = useAvatarStore((state) => state.transformMode)
  const updateBitPosition = useAvatarStore((state) => state.updateBitPosition)
  const updateBitRotation = useAvatarStore((state) => state.updateBitRotation)
  const updateBitScale = useAvatarStore((state) => state.updateBitScale)
  const selectInstance = useAvatarStore((state) => state.selectInstance)
  const startTransform = useAvatarStore((state) => state.startTransform)
  const endTransform = useAvatarStore((state) => state.endTransform)
  
  const bit = getBit(instance.bitId)
  const joint = getJoint(BipedalSkeletonV1, instance.jointId)
  const material = getMaterial(instance.material.materialId)
  
  const isSelected = selectedInstanceId === instance.id
  
  // Calculate final position (joint position + custom offset)
  const jointPos = joint?.position as Vector3 | undefined
  const finalPosition: [number, number, number] = jointPos ? [
    jointPos.x + instance.transform.position[0],
    jointPos.y + instance.transform.position[1],
    jointPos.z + instance.transform.position[2]
  ] : instance.transform.position
  
  // Handle transform changes
  useEffect(() => {
    if (!transformRef.current || !groupRef.current) return
    
    const controls = transformRef.current
    
    const handleChange = () => {
      if (!groupRef.current || !joint) return
      
      const position = groupRef.current.position
      const rotation = groupRef.current.rotation
      const scale = groupRef.current.scale
      const jointPos = joint.position as Vector3
      
      // Calculate position offset from joint
      const positionOffset: [number, number, number] = [
        position.x - jointPos.x,
        position.y - jointPos.y,
        position.z - jointPos.z
      ]
      
      updateBitPosition(instance.id, positionOffset)
      updateBitRotation(instance.id, [rotation.x, rotation.y, rotation.z])
      updateBitScale(instance.id, [scale.x, scale.y, scale.z])
    }
    
    // Handle dragging to disable OrbitControls
    const handleDraggingChanged = (event: {value: boolean}) => {
      // Disable OrbitControls during dragging by dispatching pointer events
      // TransformControls already handles this internally, but we can add extra safety
      if (event.value) {
        // Started dragging - capture before state
        startTransform()
        document.body.style.cursor = 'grabbing'
      } else {
        // Stopped dragging - record history with before/after states
        endTransform()
        document.body.style.cursor = 'default'
      }
    }
    
    // @ts-expect-error - TransformControls types don't include change event
    controls.addEventListener('change', handleChange)
    // @ts-expect-error - TransformControls types don't include dragging-changed event
    controls.addEventListener('dragging-changed', handleDraggingChanged)
    
    return () => {
      // @ts-expect-error - TransformControls types don't include change event
      controls.removeEventListener('change', handleChange)
      // @ts-expect-error - TransformControls types don't include dragging-changed event
      controls.removeEventListener('dragging-changed', handleDraggingChanged)
    }
  }, [instance.id, joint, updateBitPosition, updateBitRotation, updateBitScale, startTransform, endTransform, scene])
  
  // Handle click to select
  const handleClick = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    selectInstance(instance.id)
  }
  
  if (!bit || !joint) return null
  
  return (
    <>
      <group 
        ref={groupRef}
        position={finalPosition}
        rotation={instance.transform.rotation}
        scale={instance.transform.scale}
        onClick={handleClick}
        userData={{ instanceId: instance.id }}
      >
        <BitModel
          bit={bit}
          materialOverride={material}
        />
      </group>
      
      {isSelected && (
        <TransformControls
          ref={transformRef}
          object={groupRef as React.RefObject<Group>}
          mode={transformMode}
          showX={true}
          showY={true}
          showZ={true}
          size={1.25}
          scaleUniform={true}
          space="local"
        />
      )}
    </>
  )
}
