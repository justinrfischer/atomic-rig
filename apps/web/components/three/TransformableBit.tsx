'use client'

import { useRef, useEffect, useState } from 'react'
import { TransformControls } from '@react-three/drei'
import { ThreeEvent, useThree } from '@react-three/fiber'
import { useAvatarStore, type BitInstance } from '@/lib/avatarStore'
import { getBit } from '@/lib/bitCatalog'
import { getMaterial } from '@/lib/materials'
import { getBone, getBoneObject } from '@/lib/skeleton'
import BitModel from './BitModel'
import * as THREE from 'three'
import type { Group, Vector3 } from 'three'
import type { TransformControls as TransformControlsImpl } from 'three-stdlib'

interface TransformableBitProps {
  instance: BitInstance
}

export default function TransformableBit({ instance }: TransformableBitProps) {
  const groupRef = useRef<Group>(null)
  const transformRef = useRef<TransformControlsImpl>(null)
  const { scene } = useThree()
  const [isParented, setIsParented] = useState(false)
  
  const selectedInstanceId = useAvatarStore((state) => state.selectedInstanceId)
  const transformMode = useAvatarStore((state) => state.transformMode)
  const updateBitPosition = useAvatarStore((state) => state.updateBitPosition)
  const updateBitRotation = useAvatarStore((state) => state.updateBitRotation)
  const updateBitScale = useAvatarStore((state) => state.updateBitScale)
  const selectInstance = useAvatarStore((state) => state.selectInstance)
  const startTransform = useAvatarStore((state) => state.startTransform)
  const endTransform = useAvatarStore((state) => state.endTransform)
  const setSelectedObject = useAvatarStore((state) => state.setSelectedObject)
  const isObjectHidden = useAvatarStore((state) => state.isObjectHidden)
  
  const bit = getBit(instance.bitId)
  const bone = getBone(instance.jointId)
  const boneObject = getBoneObject(instance.jointId)
  const material = getMaterial(instance.material.materialId)
  
  const isSelected = selectedInstanceId === instance.id
  const isHidden = isObjectHidden(instance.id)
  
  // Parent bit group to bone object for animation support
  useEffect(() => {
    if (!groupRef.current || !boneObject || !bone) {
      if (!boneObject) console.log(`[TransformableBit] Waiting for bone object: ${instance.jointId}`)
      return
    }
    
    // Don't re-parent if already parented
    if (groupRef.current.parent === boneObject) {
      if (!isParented) setIsParented(true)
      return
    }
    
    console.log(`\n=== PARENTING BIT ${instance.id} TO BONE ${instance.jointId} ===`)
    console.log('Bit isDirty flag:', instance.isDirty)
    console.log('Bit transform:', instance.transform)
    
    // Check if this is a clean loaded bit vs a dirty (new/modified) bit
    // Clean bits (loaded from JSON): isDirty is false or undefined - apply transforms directly
    // Dirty bits (newly placed or needs recalc): isDirty is true - calculate world-to-local conversion
    const needsWorldToLocalConversion = instance.isDirty === true
    
    if (!needsWorldToLocalConversion) {
      console.log('Clean bit: Applying stored local transforms directly')
      
      // This is a clean bit - use stored local transforms directly
      groupRef.current.position.set(
        instance.transform.position[0],
        instance.transform.position[1],
        instance.transform.position[2]
      )
      groupRef.current.rotation.set(
        instance.transform.rotation[0],
        instance.transform.rotation[1],
        instance.transform.rotation[2]
      )
      groupRef.current.scale.set(
        instance.transform.scale[0],
        instance.transform.scale[1],
        instance.transform.scale[2]
      )
      
      // Parent to bone
      boneObject.add(groupRef.current)
      setIsParented(true)
      console.log('=== CLEAN BIT PARENTING COMPLETE ===\n')
      return
    }
    
    // This is a newly placed bit - calculate world-to-local conversion
    console.log('Dirty bit: Calculating world-to-local transform conversion')
    
    // Calculate the intended world position (bone world pos + stored offset)
    const boneWorldPos = bone.position as Vector3
    const intendedWorldX = boneWorldPos.x + instance.transform.position[0]
    const intendedWorldY = boneWorldPos.y + instance.transform.position[1]
    const intendedWorldZ = boneWorldPos.z + instance.transform.position[2]
    
    console.log('Bone world position:', { x: boneWorldPos.x, y: boneWorldPos.y, z: boneWorldPos.z })
    console.log('Stored transform:', { 
      position: instance.transform.position,
      rotation: instance.transform.rotation,
      scale: instance.transform.scale
    })
    console.log('Intended world position:', { x: intendedWorldX, y: intendedWorldY, z: intendedWorldZ })
    
    // Set world transforms before parenting
    groupRef.current.position.set(intendedWorldX, intendedWorldY, intendedWorldZ)
    groupRef.current.rotation.set(
      instance.transform.rotation[0],
      instance.transform.rotation[1],
      instance.transform.rotation[2]
    )
    groupRef.current.scale.set(
      instance.transform.scale[0],
      instance.transform.scale[1],
      instance.transform.scale[2]
    )
    groupRef.current.updateMatrixWorld(true)
    
    // Get world transforms before parenting
    const worldPosBefore = new THREE.Vector3()
    const worldRotBefore = new THREE.Quaternion()
    const worldScaleBefore = new THREE.Vector3()
    groupRef.current.getWorldPosition(worldPosBefore)
    groupRef.current.getWorldQuaternion(worldRotBefore)
    groupRef.current.getWorldScale(worldScaleBefore)
    const worldEulerBefore = new THREE.Euler().setFromQuaternion(worldRotBefore)
    
    console.log('World transforms before parenting:', {
      position: { x: worldPosBefore.x, y: worldPosBefore.y, z: worldPosBefore.z },
      rotation: { x: worldEulerBefore.x, y: worldEulerBefore.y, z: worldEulerBefore.z },
      scale: { x: worldScaleBefore.x, y: worldScaleBefore.y, z: worldScaleBefore.z }
    })
    
    // Parent to bone - this will change the local transforms
    boneObject.add(groupRef.current)
    
    // Now convert back to get the correct local transforms that maintain world transforms
    // Build a matrix from our DESIRED world transforms
    const desiredWorldMatrix = new THREE.Matrix4()
    desiredWorldMatrix.compose(worldPosBefore, worldRotBefore, worldScaleBefore)
    
    // Get bone's world transform
    boneObject.updateMatrixWorld(true)
    const boneWorldMatrix = boneObject.matrixWorld
    const boneWorldMatrixInv = boneWorldMatrix.clone().invert()
    
    // Calculate local transform needed to achieve desired world transform
    const localMatrix = new THREE.Matrix4()
    localMatrix.multiplyMatrices(boneWorldMatrixInv, desiredWorldMatrix)
    
    // Decompose to get local position, rotation, scale
    const localPos = new THREE.Vector3()
    const localRot = new THREE.Quaternion()
    const localScale = new THREE.Vector3()
    localMatrix.decompose(localPos, localRot, localScale)
    
    // Apply the local transforms
    groupRef.current.position.copy(localPos)
    groupRef.current.quaternion.copy(localRot)
    groupRef.current.scale.copy(localScale)
    groupRef.current.updateMatrixWorld(true)
    
    // Verify world transforms are preserved
    const worldPosAfter = new THREE.Vector3()
    const worldRotAfter = new THREE.Quaternion()
    const worldScaleAfter = new THREE.Vector3()
    groupRef.current.getWorldPosition(worldPosAfter)
    groupRef.current.getWorldQuaternion(worldRotAfter)
    groupRef.current.getWorldScale(worldScaleAfter)
    const worldEulerAfter = new THREE.Euler().setFromQuaternion(worldRotAfter)
    
    console.log('World transforms after parenting:', {
      position: { x: worldPosAfter.x, y: worldPosAfter.y, z: worldPosAfter.z },
      rotation: { x: worldEulerAfter.x, y: worldEulerAfter.y, z: worldEulerAfter.z },
      scale: { x: worldScaleAfter.x, y: worldScaleAfter.y, z: worldScaleAfter.z }
    })
    console.log('Difference:', { 
      dx: worldPosAfter.x - worldPosBefore.x, 
      dy: worldPosAfter.y - worldPosBefore.y, 
      dz: worldPosAfter.z - worldPosBefore.z,
      drx: worldEulerAfter.x - worldEulerBefore.x,
      dry: worldEulerAfter.y - worldEulerBefore.y,
      drz: worldEulerAfter.z - worldEulerBefore.z,
      dsx: worldScaleAfter.x - worldScaleBefore.x,
      dsy: worldScaleAfter.y - worldScaleBefore.y,
      dsz: worldScaleAfter.z - worldScaleBefore.z
    })
    
    // Convert rotation to euler for storage
    const localEuler = new THREE.Euler().setFromQuaternion(localRot)
    
    // Store the local transforms
    console.log('Final local transforms:', { 
      position: { x: localPos.x, y: localPos.y, z: localPos.z },
      rotation: { x: localEuler.x, y: localEuler.y, z: localEuler.z },
      scale: { x: localScale.x, y: localScale.y, z: localScale.z }
    })
    
    updateBitPosition(instance.id, [localPos.x, localPos.y, localPos.z])
    updateBitRotation(instance.id, [localEuler.x, localEuler.y, localEuler.z])
    updateBitScale(instance.id, [localScale.x, localScale.y, localScale.z])
    
    setIsParented(true)
    console.log(`=== PARENTING COMPLETE ===\n`)
  }, [boneObject, bone, instance.id, instance.jointId, instance.transform.position, updateBitPosition, isParented])
  
  // Apply transform updates to already-parented bits (e.g., after loading from saved data)
  useEffect(() => {
    if (!groupRef.current || !isParented || instance.isDirty === true) return
    
    // Only update if the bit is already parented and not dirty (i.e., loaded from save)
    // This ensures that when we reload an avatar with modified transforms, they get applied
    console.log(`[TransformableBit] Applying transform update to parented bit ${instance.id}`)
    
    groupRef.current.position.set(
      instance.transform.position[0],
      instance.transform.position[1],
      instance.transform.position[2]
    )
    groupRef.current.rotation.set(
      instance.transform.rotation[0],
      instance.transform.rotation[1],
      instance.transform.rotation[2]
    )
    groupRef.current.scale.set(
      instance.transform.scale[0],
      instance.transform.scale[1],
      instance.transform.scale[2]
    )
  }, [isParented, instance.transform.position, instance.transform.rotation, instance.transform.scale, instance.isDirty, instance.id])
  
  // Handle transform changes
  useEffect(() => {
    if (!transformRef.current || !groupRef.current) return
    
    const controls = transformRef.current
    
    const handleChange = () => {
      if (!groupRef.current) return
      
      const position = groupRef.current.position
      const rotation = groupRef.current.rotation
      const scale = groupRef.current.scale
      
      // Verify parent is the bone object
      const parentName = (groupRef.current.parent as any)?.name || 'no parent'
      console.log(`[TransformableBit] handleChange for ${instance.id}:`, {
        bitId: instance.bitId,
        parent: parentName,
        expectedParent: instance.jointId,
        position: [position.x, position.y, position.z],
        isLocalSpace: parentName === instance.jointId
      })
      
      // Position is already in local space relative to bone (IF parented)
      const localPosition: [number, number, number] = [
        position.x,
        position.y,
        position.z
      ]
      
      updateBitPosition(instance.id, localPosition)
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
  }, [instance.id, bone, updateBitPosition, updateBitRotation, updateBitScale, startTransform, endTransform])
  
  // Handle click to select
  const handleClick = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    selectInstance(instance.id)
    setSelectedObject(instance.id, 'bit') // Sync with outliner
  }
  
  if (!bit || !bone) {
    console.log('[TransformableBit] Missing bit or bone:', { bitId: instance.bitId, jointId: instance.jointId, hasBit: !!bit, hasBone: !!bone })
    return null
  }
  
  console.log('[TransformableBit] Rendering bit:', { 
    bitId: instance.bitId, 
    bitName: bit.name,
    jointId: instance.jointId, 
    position: instance.transform.position,
    isParented,
    hasBoneObject: !!boneObject
  })
  
  // Always render the group so ref gets set and parenting can happen
  console.log(`Rendering TransformableBit: ${instance.id}`)
  console.log(`  - bitName: ${bit?.name || 'unknown'}`)
  console.log(`  - jointId: ${instance.jointId}`)
  console.log(`  - position: [${instance.transform.position.join(', ')}]`)
  console.log(`  - rotation: [${instance.transform.rotation.join(', ')}]`)
  console.log(`  - scale: [${instance.transform.scale.join(', ')}]`)
  console.log(`  - isParented: ${isParented}`)
  console.log(`  - hasBoneObject: ${!!getBoneObject(instance.jointId)}`)
  
  // Don't render if hidden
  if (isHidden) {
    return null
  }
  
  return (
    <>
      <group 
        ref={groupRef}
        position={instance.transform.position}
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
          space="local"
        />
      )}
    </>
  )
}
