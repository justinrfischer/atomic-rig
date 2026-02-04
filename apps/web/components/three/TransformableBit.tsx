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
  const initialTransformsApplied = useRef(false)
  const currentInstanceId = useRef(instance.id)
  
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
  const isObjectLocked = useAvatarStore((state) => state.isObjectLocked)
  
  const bit = getBit(instance.bitId)
  const bone = getBone(instance.jointId)
  const boneObject = getBoneObject(instance.jointId)
  const material = getMaterial(instance.material.materialId)
  
  const isSelected = selectedInstanceId === instance.id
  const isHidden = isObjectHidden(instance.id)
  const isLocked = isObjectLocked(instance.id)
  
  // Reset flag when instance changes (new bit loaded)
  if (currentInstanceId.current !== instance.id) {
    currentInstanceId.current = instance.id
    initialTransformsApplied.current = false
  }
  
  // Update visibility when isHidden changes - traverse all children
  useEffect(() => {
    if (groupRef.current) {
      const shouldBeVisible = !isHidden
      groupRef.current.visible = shouldBeVisible
      // Also traverse all children to ensure they're hidden
      groupRef.current.traverse((child) => {
        child.visible = shouldBeVisible
      })
    }
  }, [isHidden, instance.id])
  
  // Parent bit group to bone object for animation support
  useEffect(() => {
    if (!groupRef.current || !boneObject || !bone) {
      return
    }
    
    // Don't re-parent if already parented
    if (groupRef.current.parent === boneObject) {
      if (!isParented) setIsParented(true)
      return
    }
    
    console.log(`[TransformableBit ${instance.bitId}] Parenting to ${instance.jointId}:`, {
      isDirty: instance.isDirty,
      transform: instance.transform
    })
    
    // Check if this is a clean loaded bit vs a dirty (new/modified) bit
    // Clean bits (loaded from JSON): isDirty is false or undefined - apply transforms directly
    // Dirty bits (newly placed or needs recalc): isDirty is true - calculate world-to-local conversion
    const needsWorldToLocalConversion = instance.isDirty === true
    
    if (!needsWorldToLocalConversion) {
      // This is a clean bit - use stored local transforms directly
      console.log(`[TransformableBit ${instance.bitId}] Clean bit - applying stored transforms directly`)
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
      initialTransformsApplied.current = true
      setIsParented(true)
      return
    }
    
    // This is a newly placed bit - calculate world-to-local conversion
    console.log(`[TransformableBit ${instance.bitId}] Dirty bit - calculating world-to-local conversion`)
    
    // Calculate the intended world position (bone world pos + stored offset)
    const boneWorldPos = bone.position as Vector3
    const intendedWorldX = boneWorldPos.x + instance.transform.position[0]
    const intendedWorldY = boneWorldPos.y + instance.transform.position[1]
    const intendedWorldZ = boneWorldPos.z + instance.transform.position[2]
    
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
    
    // Convert rotation to euler for storage
    const localEuler = new THREE.Euler().setFromQuaternion(localRot)
    
    // Store the local transforms
    updateBitPosition(instance.id, [localPos.x, localPos.y, localPos.z])
    updateBitRotation(instance.id, [localEuler.x, localEuler.y, localEuler.z])
    updateBitScale(instance.id, [localScale.x, localScale.y, localScale.z])
    
    initialTransformsApplied.current = true
    setIsParented(true)
  }, [boneObject, bone, instance.id, instance.jointId, updateBitPosition, updateBitRotation, updateBitScale])
  
  // Listen for external transform updates (undo/redo, property panel)
  // This is an imperative update mechanism that avoids reactive dependency issues
  useEffect(() => {
    if (!groupRef.current) return
    
    const handleTransformUpdate = (event: CustomEvent<{ instanceId?: string }>) => {
      // Only update if this instance is affected (or if no instanceId specified, update all)
      if (event.detail?.instanceId && event.detail.instanceId !== instance.id) {
        return
      }
      
      if (!groupRef.current) return
      
      console.log(`[TransformableBit ${instance.bitId}] Received transform update event, applying transforms from store`)
      
      // Apply transforms from store to THREE.js object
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
    }
    
    // Listen for custom event
    window.addEventListener('avatarTransformsUpdated', handleTransformUpdate as EventListener)
    
    return () => {
      window.removeEventListener('avatarTransformsUpdated', handleTransformUpdate as EventListener)
    }
  }, [instance.id, instance.bitId, instance.transform])
  
  // Handle transform changes
  useEffect(() => {
    if (!transformRef.current || !groupRef.current) return
    
    const controls = transformRef.current
    
    const handleChange = () => {
      if (!groupRef.current) return
      
      const position = groupRef.current.position
      const rotation = groupRef.current.rotation
      const scale = groupRef.current.scale
      
      // Position is already in local space relative to bone (IF parented)
      const localPosition: [number, number, number] = [
        position.x,
        position.y,
        position.z
      ]
      
      const localRotation: [number, number, number] = [rotation.x, rotation.y, rotation.z]
      const localScale: [number, number, number] = [scale.x, scale.y, scale.z]
      
      console.log(`[TransformableBit ${instance.bitId}@${instance.jointId}] handleChange:`, {
        instanceId: instance.id.slice(0, 8),
        position: localPosition,
        rotation: localRotation,
        scale: localScale,
        currentStoreRotation: instance.transform.rotation
      })
      
      updateBitPosition(instance.id, localPosition)
      updateBitRotation(instance.id, localRotation)
      updateBitScale(instance.id, localScale)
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
  }, [isSelected, instance.id, bone, updateBitPosition, updateBitRotation, updateBitScale, startTransform, endTransform])
  
  // Handle click to select
  const handleClick = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    selectInstance(instance.id)
    setSelectedObject(instance.id, 'bit') // Sync with outliner
  }
  
  if (!bit || !bone) {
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
      
      {isSelected && !isLocked && (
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
