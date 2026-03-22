'use client'

import { useRef, useEffect, useState } from 'react'
import { TransformControls } from '@react-three/drei'
import { ThreeEvent, useThree } from '@react-three/fiber'
import { useAvatarStore, type BitInstance } from '@/lib/avatarStore'
import { getBit, type BitDefinition } from '@/lib/bitCatalog'
import { getBone, getBoneObject } from '@/lib/skeleton'
import BitModel from './BitModel'
import * as THREE from 'three'
import type { Group, Vector3 } from 'three'
import type { TransformControls as TransformControlsImpl } from 'three-stdlib'

// ── Signed-URL refresh helpers ───────────────────────────────────────────────

function getSignedUrlExpiry(url: string): number | null {
  try {
    const token = new URL(url).searchParams.get('token')
    if (!token) return null
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return typeof payload.exp === 'number' ? payload.exp : null
  } catch {
    return null
  }
}

function isSignedUrlNearExpiry(url: string): boolean {
  const exp = getSignedUrlExpiry(url)
  if (exp === null) return false
  return Date.now() / 1000 > exp - 300 // refresh within 5 min of expiry
}

/**
 * Returns a valid modelPath for the bit.
 * If the bit has an expired (or near-expiry) Supabase signed URL, fetches a
 * fresh 7-day one. Returns null while the refresh fetch is in-flight so the
 * caller can skip rendering BitModel until a valid URL is available.
 */
function useRefreshedBitUrl(bit: BitDefinition | undefined): string | null {
  const alreadyExpired = !!(bit?.isCustom && bit.modelPath.includes('/sign/') && isSignedUrlNearExpiry(bit.modelPath))
  const [modelPath, setModelPath] = useState<string | null>(alreadyExpired ? null : (bit?.modelPath ?? null))

  useEffect(() => {
    if (!bit) { setModelPath(null); return }
    if (!bit.isCustom || !bit.modelPath.includes('/sign/')) {
      setModelPath(bit.modelPath)
      return
    }
    if (!isSignedUrlNearExpiry(bit.modelPath)) {
      setModelPath(bit.modelPath)
      return
    }
    // URL is expired — fetch a fresh signed URL
    setModelPath(null)
    fetch(`/api/refresh-bit-url?bitId=${encodeURIComponent(bit.id)}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then(({ modelPath: fresh }: { modelPath: string }) => setModelPath(fresh))
      .catch(() => setModelPath(bit.modelPath)) // fallback: let useGLTF show its own error
  }, [bit?.id, bit?.modelPath])

  return modelPath
}

// ─────────────────────────────────────────────────────────────────────────────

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
  // rAF handle for throttling handleChange store writes
  const rafPendingRef = useRef<number | null>(null)
  
  const selectedInstanceId = useAvatarStore((state) => state.selectedInstanceId)
  const transformMode = useAvatarStore((state) => state.transformMode)
  const updateBitPosition = useAvatarStore((state) => state.updateBitPosition)
  const updateBitRotation = useAvatarStore((state) => state.updateBitRotation)
  const updateBitScale = useAvatarStore((state) => state.updateBitScale)
  const updateBitTransform = useAvatarStore((state) => state.updateBitTransform)
  const selectInstance = useAvatarStore((state) => state.selectInstance)
  const startTransform = useAvatarStore((state) => state.startTransform)
  const endTransform = useAvatarStore((state) => state.endTransform)
  const setSelectedObject = useAvatarStore((state) => state.setSelectedObject)
  const toggleInstanceSelection = useAvatarStore((state) => state.toggleInstanceSelection)
  const isObjectHidden = useAvatarStore((state) => state.isObjectHidden)
  const isObjectLocked = useAvatarStore((state) => state.isObjectLocked)
  const selectedInstanceIds = useAvatarStore((state) => state.selectedInstanceIds)
  
  const bit = getBit(instance.bitId)
  const bone = getBone(instance.jointId)

  // boneObject is kept in state so the parenting effect re-fires when the
  // skeleton is (re)loaded and setBoneObjects() fires 'skeletonBoneObjectsReady'.
  // Without this, TransformableBit would read a null ref on first render after
  // a Viewport remount and never retry — causing invisible/misplaced bits.
  const [boneObject, setBoneObjectState] = useState(() => getBoneObject(instance.jointId))

  // Re-read boneObject whenever the skeleton fires a ready event or joint changes
  useEffect(() => {
    // Immediately try to get the current object (covers already-ready case)
    setBoneObjectState(getBoneObject(instance.jointId))

    const handleSkeletonReady = () => {
      setBoneObjectState(getBoneObject(instance.jointId))
    }
    window.addEventListener('skeletonBoneObjectsReady', handleSkeletonReady)
    return () => window.removeEventListener('skeletonBoneObjectsReady', handleSkeletonReady)
  }, [instance.jointId])
  // Pass the full MaterialChannels directly to BitModel — no preset lookup needed
  const material = instance.material
  
  const isSelected = selectedInstanceId === instance.id
  const isMultiSelected = selectedInstanceIds.has(instance.id)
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
    
    // Check if we have intelligent placement metadata
    const hasIntelligentPlacement = instance.metadata?.jointWorldPosition !== undefined
    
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
    
    // Parent to bone first
    boneObject.add(groupRef.current)
    
    // If we have intelligent placement metadata, skip the old world-to-local conversion
    // The intelligent placement useEffect will handle positioning
    if (hasIntelligentPlacement) {
      console.log(`[TransformableBit ${instance.bitId}] Has intelligent placement metadata - will be positioned by separate useEffect`)
      initialTransformsApplied.current = true
      setIsParented(true)
      return
    }
    
    // This is a newly placed bit without intelligent placement - calculate world-to-local conversion
    console.log(`[TransformableBit ${instance.bitId}] Dirty bit - calculating world-to-local conversion`)
    
    // Get bone's actual current world position (not from skeleton data)
    const boneWorldPos = new THREE.Vector3()
    boneObject.getWorldPosition(boneWorldPos)
    
    console.log(`[TransformableBit ${instance.bitId}] Bone world position:`, {
      x: boneWorldPos.x,
      y: boneWorldPos.y,
      z: boneWorldPos.z
    })
    console.log(`[TransformableBit ${instance.bitId}] Stored offset:`, instance.transform.position)
    
    // Calculate the intended world position (bone world pos + stored offset)
    const intendedWorldX = boneWorldPos.x + instance.transform.position[0]
    const intendedWorldY = boneWorldPos.y + instance.transform.position[1]
    const intendedWorldZ = boneWorldPos.z + instance.transform.position[2]
    
    console.log(`[TransformableBit ${instance.bitId}] Intended world position:`, {
      x: intendedWorldX,
      y: intendedWorldY,
      z: intendedWorldZ
    })
    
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
    
    // Note: Already parented to bone earlier, no need to add again
    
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

      // Throttle: batch all change events within a single animation frame into
      // one store write. Three.js TransformControls can fire 'change' many times
      // per frame; without throttling each call triggers a full Zustand update
      // (3 separate `set()` calls previously), cascading into enough re-renders
      // to saturate Clerk’s token endpoint (HTTP 429).
      if (rafPendingRef.current !== null) return

      rafPendingRef.current = requestAnimationFrame(() => {
        rafPendingRef.current = null
        if (!groupRef.current) return

        const position = groupRef.current.position
        const rotation = groupRef.current.rotation
        const scale = groupRef.current.scale

        const localPosition: [number, number, number] = [position.x, position.y, position.z]
        const localRotation: [number, number, number] = [rotation.x, rotation.y, rotation.z]
        const localScale: [number, number, number] = [scale.x, scale.y, scale.z]

        console.log(`[TransformableBit ${instance.bitId}@${instance.jointId}] handleChange (rAF):`, {
          instanceId: instance.id.slice(0, 8),
          position: localPosition,
          rotation: localRotation,
          scale: localScale,
        })

        // Single batched store write instead of three separate set() calls.
        updateBitTransform(instance.id, localPosition, localRotation, localScale)
      })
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
      // Cancel any pending rAF to prevent stale updates after cleanup
      if (rafPendingRef.current !== null) {
        cancelAnimationFrame(rafPendingRef.current)
        rafPendingRef.current = null
      }
      // @ts-expect-error - TransformControls types don't include change event
      controls.removeEventListener('change', handleChange)
      // @ts-expect-error - TransformControls types don't include dragging-changed event
      controls.removeEventListener('dragging-changed', handleDraggingChanged)
    }
  }, [isSelected, instance.id, bone, updateBitTransform, startTransform, endTransform])
  
  // Intelligent bit placement: position, rotation, and scale
  // IMPORTANT: When this runs, the group is ALREADY parented to the bone.
  // All position/quaternion/scale values set on groupRef are LOCAL (relative to bone).
  // We must compute the desired world matrix mathematically, then convert to local space.
  useEffect(() => {
    if (!groupRef.current || !instance.isDirty || !isParented || !boneObject) return
    
    const metadata = instance.metadata
    if (!metadata?.jointWorldPosition) {
      console.log(`[TransformableBit ${instance.bitId}] No metadata for intelligent placement`)
      return
    }
    
    const jointWorldPos = new THREE.Vector3(...metadata.jointWorldPosition)
    const avgChildPos = metadata.averageChildPosition 
      ? new THREE.Vector3(...metadata.averageChildPosition) 
      : null
    
    console.log(`[TransformableBit ${instance.bitId}] Starting intelligent placement`)
    
    // Wait for BitModel to fully load so we can calculate bounding box
    setTimeout(() => {
      if (!groupRef.current) return
      
      // Reset transforms to identity so bbox reflects the model's native space
      groupRef.current.position.set(0, 0, 0)
      groupRef.current.quaternion.identity()
      groupRef.current.scale.set(1, 1, 1)
      groupRef.current.updateMatrixWorld(true)
      
      // Step 1: Calculate bit's bounding box in model-local space
      // We need the bbox in the bit's own coordinate system (not world space)
      // to correctly identify which LOCAL axis is the longest.
      // We compute this by traversing geometry and using only the local matrix
      // (relative to the group), not the full world matrix.
      const localBox = new THREE.Box3()
      groupRef.current.traverse((child: THREE.Object3D) => {
        const mesh = child as THREE.Mesh
        if (mesh.isMesh && mesh.geometry) {
          const geo = mesh.geometry
          if (!geo.boundingBox) geo.computeBoundingBox()
          if (geo.boundingBox) {
            // Get the mesh's matrix relative to the group (our root)
            const relativeMatrix = new THREE.Matrix4()
            // child.matrixWorld = groupRef.matrixWorld * relativeMatrix
            // relativeMatrix = groupRef.matrixWorldInverse * child.matrixWorld
            const groupWorldInv = groupRef.current!.matrixWorld.clone().invert()
            relativeMatrix.multiplyMatrices(groupWorldInv, child.matrixWorld)
            
            const meshBox = geo.boundingBox.clone()
            meshBox.applyMatrix4(relativeMatrix)
            localBox.union(meshBox)
          }
        }
      })
      
      const size = new THREE.Vector3()
      if (localBox.isEmpty()) {
        // Fallback: use world-space bbox (less accurate but better than nothing)
        const fallbackBox = new THREE.Box3().setFromObject(groupRef.current)
        fallbackBox.getSize(size)
      } else {
        localBox.getSize(size)
      }
      
      console.log(`[TransformableBit ${instance.bitId}] Bounding box size:`, {
        x: size.x.toFixed(4),
        y: size.y.toFixed(4),
        z: size.z.toFixed(4)
      })
      
      // Step 2: Find the longest axis of the bounding box
      let longestAxisLocal = new THREE.Vector3(0, 1, 0) // Default Y-up
      let longestLength = size.y
      
      if (size.x >= size.y && size.x >= size.z) {
        longestAxisLocal = new THREE.Vector3(1, 0, 0)
        longestLength = size.x
      } else if (size.z >= size.y && size.z >= size.x) {
        longestAxisLocal = new THREE.Vector3(0, 0, 1)
        longestLength = size.z
      }
      
      console.log(`[TransformableBit ${instance.bitId}] Longest axis:`, longestAxisLocal.toArray(), 'length:', longestLength.toFixed(4))
      
      // Step 3: Calculate desired world position (midpoint between joint and avg children)
      let desiredWorldPos: THREE.Vector3
      if (avgChildPos) {
        desiredWorldPos = new THREE.Vector3().addVectors(jointWorldPos, avgChildPos).multiplyScalar(0.5)
      } else {
        // No children — just place at joint position
        desiredWorldPos = jointWorldPos.clone()
      }
      
      // Step 4: Calculate desired world rotation 
      // Orient the bit's longest axis toward the average child direction
      let desiredWorldQuat = new THREE.Quaternion() // identity
      let scaleFactor = 1.0
      
      if (avgChildPos) {
        // Direction from joint to average child in world space
        const boneDirection = new THREE.Vector3().subVectors(avgChildPos, jointWorldPos)
        const boneLength = boneDirection.length()
        
        if (boneLength > 0.0001) {
          boneDirection.normalize()
          
          // Rotation that aligns the bit's longest local axis with the bone direction
          desiredWorldQuat = new THREE.Quaternion().setFromUnitVectors(longestAxisLocal, boneDirection)
          
          // Step 5: Scale the longest axis to span from joint to avg child
          if (longestLength > 0.0001) {
            scaleFactor = boneLength / longestLength
          }
          
          console.log(`[TransformableBit ${instance.bitId}] Bone direction:`, boneDirection.toArray().map(v => v.toFixed(4)))
          console.log(`[TransformableBit ${instance.bitId}] Bone length: ${boneLength.toFixed(4)}, Scale factor: ${scaleFactor.toFixed(4)}`)
        }
      }
      
      // Step 6: Build desired world matrix from computed transforms
      const desiredWorldScale = new THREE.Vector3(scaleFactor, scaleFactor, scaleFactor)
      const desiredWorldMatrix = new THREE.Matrix4()
      desiredWorldMatrix.compose(desiredWorldPos, desiredWorldQuat, desiredWorldScale)
      
      // Step 7: Convert desired world matrix to bone-local matrix
      // localMatrix = boneWorldMatrixInverse * desiredWorldMatrix
      boneObject.updateMatrixWorld(true)
      const boneWorldMatrixInv = boneObject.matrixWorld.clone().invert()
      
      const localMatrix = new THREE.Matrix4()
      localMatrix.multiplyMatrices(boneWorldMatrixInv, desiredWorldMatrix)
      
      // Decompose to get local transforms
      const localPos = new THREE.Vector3()
      const localQuat = new THREE.Quaternion()
      const localScale = new THREE.Vector3()
      localMatrix.decompose(localPos, localQuat, localScale)
      
      // Step 8: Apply local transforms to the (already-parented) group
      groupRef.current.position.copy(localPos)
      groupRef.current.quaternion.copy(localQuat)
      groupRef.current.scale.copy(localScale)
      groupRef.current.updateMatrixWorld(true)
      
      // Store in state so transforms persist
      const localEuler = new THREE.Euler().setFromQuaternion(localQuat)
      updateBitPosition(instance.id, [localPos.x, localPos.y, localPos.z])
      updateBitRotation(instance.id, [localEuler.x, localEuler.y, localEuler.z])
      updateBitScale(instance.id, [localScale.x, localScale.y, localScale.z])
      
      console.log(`[TransformableBit ${instance.bitId}] Intelligent placement complete:`, {
        desiredWorldPos: desiredWorldPos.toArray().map(v => v.toFixed(4)),
        localPosition: [localPos.x, localPos.y, localPos.z].map(v => v.toFixed(4)),
        localRotation: [localEuler.x, localEuler.y, localEuler.z].map(v => v.toFixed(4)),
        localScale: [localScale.x, localScale.y, localScale.z].map(v => v.toFixed(4))
      })
    }, 150) // Wait for bit model to load
  }, [isParented, instance.isDirty, instance.id, instance.bitId, instance.metadata, boneObject, updateBitPosition, updateBitRotation, updateBitScale])
  
  // Resolve a valid model URL — refreshes if the Supabase signed URL has expired
  const modelPath = useRefreshedBitUrl(bit)

  // Handle click to select
  const handleClick = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    
    // Ctrl/Cmd+Click for multi-select
    if (e.nativeEvent.ctrlKey || e.nativeEvent.metaKey) {
      toggleInstanceSelection(instance.id)
    } else {
      selectInstance(instance.id)
      setSelectedObject(instance.id, 'bit') // Sync with outliner
    }
  }
  
  if (!bit || !bone || !modelPath) {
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
          bit={{ ...bit, modelPath }}
          materialOverride={material}
          selectionType={
            isSelected 
              ? 'primary'
              : isMultiSelected 
                ? 'secondary'
                : null
          }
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
