'use client'

import { useRef, useEffect, useState } from 'react'
import { TransformControls } from '@react-three/drei'
import { Select } from '@react-three/postprocessing'
import { ThreeEvent, useThree } from '@react-three/fiber'
import { useAvatarStore, type BitInstance } from '@/lib/avatarStore'
import { getBit, type BitDefinition } from '@/lib/bitCatalog'
import { getBone, getBoneObject } from '@/lib/skeleton'
import { useSelectionRegistry } from './selectionRegistry'
import BitModel from './BitModel'
import * as THREE from 'three'
import type { Group, Vector3 } from 'three'
import type { TransformControls as TransformControlsImpl } from 'three-stdlib'

// Center/bilateral joints where auto-rotation makes no sense (multiple children
// going in different directions). Auto-position and auto-scale still apply.
// LeftHand/RightHand each have 5 finger-root children spreading in a fan — using
// boneDirection on them rotates the centroid offset into a bad axis, pushing bits
// far below the wrist. The cluster-centroid approach avoids that entirely.
const CENTER_JOINTS = new Set([
  'mixamorig:Head', 'mixamorig:Neck',
  'mixamorig:Hips', 'mixamorig:Spine', 'mixamorig:Spine1', 'mixamorig:Spine2',
  'mixamorig:LeftHand', 'mixamorig:RightHand',
  // Without prefix (used in some imported skeletons)
  'Head', 'Neck', 'Hips', 'Spine', 'Spine1', 'Spine2',
  'LeftHand', 'RightHand',
])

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

  const registry = useSelectionRegistry()

  useEffect(() => {
    const obj = groupRef.current
    if (!obj) return
    registry.register(instance.id, obj)
    return () => registry.unregister(instance.id)
  }, [instance.id, registry])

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
  // Only pass material override once GLB values have been read; before that, let BitModel
  // show the original embedded GLB material directly (prevents defaultChannels scalars from
  // overriding the embedded roughness/metalness and causing incorrect flat shading on placement).
  const material = instance.materialLoadedFromGlb ? instance.material : undefined
  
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
    
    // Clean bits (loaded from JSON with isDirty=false): apply stored transforms directly.
    // Dirty bits (newly placed, MCP-created, or needs recalc): defer to intelligent placement.
    const needsWorldToLocalConversion = instance.isDirty === true

    if (!needsWorldToLocalConversion) {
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

      // Cleanup: remove from bone parent on unmount / re-parent
      return () => {
        if (groupRef.current?.parent) {
          groupRef.current.parent.remove(groupRef.current)
        }
      }
    }
    
    // Parent to bone first
    boneObject.add(groupRef.current)

    // All dirty bits are handled by the intelligent placement useEffect below.
    // That effect computes bone-proportional scale/position from live bone objects,
    // covering both editor-placed bits (which have pre-computed metadata) and
    // MCP-created / imported bits (which compute positions on-the-fly).
    initialTransformsApplied.current = true
    setIsParented(true)

    // Cleanup: remove from bone parent when this effect re-runs or the component
    // unmounts (avatar change, bit removal). Without this the Three.js group stays
    // attached to the bone as an orphaned child when the React component is gone.
    return () => {
      if (groupRef.current?.parent) {
        groupRef.current.parent.remove(groupRef.current)
      }
    }
  }, [boneObject, bone, instance.id, instance.jointId, updateBitPosition, updateBitRotation, updateBitScale])
  
  // Listen for external transform updates (undo/redo, property panel)
  // This is an imperative update mechanism that avoids reactive dependency issues.
  // NOTE: Do NOT add an early-return guard on groupRef.current here. When the component
  // first mounts, modelPath is null so the group isn't rendered yet (groupRef.current=null).
  // The effect deps [instance.id, instance.bitId] don't include modelPath, so if we return
  // early here the effect won't re-run when the model loads and the listener is never
  // registered. The handler itself guards if (!groupRef.current) return, so it's safe.
  useEffect(() => {
    const handleTransformUpdate = (event: CustomEvent<{ instanceId?: string }>) => {
      // Only update if this instance is affected (or if no instanceId specified, update all)
      if (event.detail?.instanceId && event.detail.instanceId !== instance.id) {
        return
      }

      if (!groupRef.current) return

      // Read from the store directly so we always get the latest values.
      // Using `instance.transform` here would be a stale closure — React hasn't
      // re-rendered yet when this event fires (it's dispatched synchronously
      // right after the store write in PropertiesPanelNew).
      const latestBit = useAvatarStore.getState().placedBits.find(b => b.id === instance.id)
      if (!latestBit) return

      groupRef.current.position.set(
        latestBit.transform.position[0],
        latestBit.transform.position[1],
        latestBit.transform.position[2]
      )
      groupRef.current.rotation.set(
        latestBit.transform.rotation[0],
        latestBit.transform.rotation[1],
        latestBit.transform.rotation[2]
      )
      groupRef.current.scale.set(
        latestBit.transform.scale[0],
        latestBit.transform.scale[1],
        latestBit.transform.scale[2]
      )
    }

    // Listen for custom event
    window.addEventListener('avatarTransformsUpdated', handleTransformUpdate as EventListener)

    return () => {
      window.removeEventListener('avatarTransformsUpdated', handleTransformUpdate as EventListener)
    }
  }, [instance.id, instance.bitId])
  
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

    // Resolve placement anchor positions — either from pre-computed metadata
    // (editor-placed bit) or computed on-the-fly from live bone objects
    // (MCP-created bit that has no stored metadata).
    let jointWorldPos: THREE.Vector3
    let avgChildPos: THREE.Vector3 | null

    const metadata = instance.metadata
    if (metadata?.jointWorldPosition) {
      jointWorldPos = new THREE.Vector3(...metadata.jointWorldPosition)
      avgChildPos = metadata.averageChildPosition
        ? new THREE.Vector3(...metadata.averageChildPosition)
        : null
    } else {
      // No metadata — compute from live skeleton (MCP-created / imported bits)
      const liveBone = getBone(instance.jointId)
      if (!liveBone) return
      boneObject.updateMatrixWorld(true)
      jointWorldPos = new THREE.Vector3()
      boneObject.getWorldPosition(jointWorldPos)

      if (liveBone.children.length > 0) {
        const childPositions: THREE.Vector3[] = []
        liveBone.children.forEach((childName: string) => {
          const childObj = getBoneObject(childName)
          if (childObj) {
            const pos = new THREE.Vector3()
            childObj.getWorldPosition(pos)
            childPositions.push(pos)
          }
        })
        if (childPositions.length > 0) {
          const avg = new THREE.Vector3()
          childPositions.forEach(p => avg.add(p))
          avg.divideScalar(childPositions.length)
          avgChildPos = avg
        } else {
          avgChildPos = null
        }
      } else {
        avgChildPos = null
      }
    }
    
    // Poll for geometry to appear (BitModel loads async via useGLTF/Suspense).
    // Using rAF avoids a fixed-delay race: we only proceed once there is
    // at least one mesh with geometry inside the group.
    let rafHandle: number
    const waitForGeometry = () => {
      if (!groupRef.current) return
      let hasMesh = false
      groupRef.current.traverse((c: THREE.Object3D) => {
        if ((c as THREE.Mesh).isMesh) hasMesh = true
      })
      if (!hasMesh) {
        rafHandle = requestAnimationFrame(waitForGeometry)
        return
      }
      runPlacement()
    }
    rafHandle = requestAnimationFrame(waitForGeometry)
    // Return cleanup so a fast unmount cancels the pending rAF
    return () => cancelAnimationFrame(rafHandle)

    function runPlacement() {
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
      const centroidLocal = new THREE.Vector3()
      if (localBox.isEmpty()) {
        // Fallback: use world-space bbox (less accurate but better than nothing)
        const fallbackBox = new THREE.Box3().setFromObject(groupRef.current)
        fallbackBox.getSize(size)
        fallbackBox.getCenter(centroidLocal)
      } else {
        localBox.getSize(size)
        localBox.getCenter(centroidLocal)
      }
      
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
      
      // Step 3: Calculate desired world position (midpoint between joint and avg children)
      let desiredWorldPos: THREE.Vector3
      if (avgChildPos) {
        desiredWorldPos = new THREE.Vector3().addVectors(jointWorldPos, avgChildPos).multiplyScalar(0.5)
      } else {
        // No children — just place at joint position
        desiredWorldPos = jointWorldPos.clone()
      }
      
      // Step 4: Calculate desired world rotation
      // Skip auto-rotation for center/bilateral joints — they have children going in
      // multiple directions so there's no meaningful "bone direction" to align to.
      const isCenterJoint = CENTER_JOINTS.has(instance.jointId)
      let desiredWorldQuat = new THREE.Quaternion() // identity
      let scaleFactor = 1.0

      if (!isCenterJoint && avgChildPos) {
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
        }
      } else if (isCenterJoint) {
        // avgChildPos is the average of all child positions. For joints like Hips whose children
        // spread in multiple directions (Spine up, LeftUpLeg/RightUpLeg down), the vectors cancel
        // and avgChildPos ≈ jointWorldPos → distToAvgChild ≈ 0 → scaleFactor stays 1.
        // Instead: read each child from the live skeleton, compute the mean DISTANCE (always > 0),
        // and place the centroid at the average of joint + all children positions.
        const liveBone = getBone(instance.jointId)
        if (liveBone && liveBone.children.length > 0 && boneObject) {
          boneObject.updateMatrixWorld(true)
          const liveJointPos = new THREE.Vector3()
          boneObject.getWorldPosition(liveJointPos)

          const childPositions: THREE.Vector3[] = []
          for (const childName of liveBone.children) {
            const childObj = getBoneObject(childName)
            if (childObj) {
              const pos = new THREE.Vector3()
              childObj.getWorldPosition(pos)
              childPositions.push(pos)
            }
          }

          if (childPositions.length > 0) {
            // Diameter of the joint cluster = max pairwise distance across [joint + all children].
            // For single-child joints this is just boneLength (same as the limb case).
            // For multi-child joints like Hips the largest pair is typically the two leg joints
            // spanning the full hip width (e.g. LeftUpLeg↔RightUpLeg ≈ 0.3m), which gives a
            // correct scale where avgChildDist (≈0.1m) would have been 3× too small.
            const clusterNodes = [liveJointPos, ...childPositions]
            let diameter = 0
            for (let i = 0; i < clusterNodes.length; i++) {
              for (let j = i + 1; j < clusterNodes.length; j++) {
                diameter = Math.max(diameter, clusterNodes[i].distanceTo(clusterNodes[j]))
              }
            }
            if (longestLength > 0.0001 && diameter > 0.0001) {
              scaleFactor = diameter / longestLength
            }

            // Center at the average of joint + all children so the bit sits in the middle of
            // the joint cluster rather than at the (possibly near-zero) avg child vector
            const clusterCenter = liveJointPos.clone()
            childPositions.forEach(cp => clusterCenter.add(cp))
            clusterCenter.divideScalar(1 + childPositions.length)
            desiredWorldPos = clusterCenter
          }
        }
      }
      
      // Step 6: Offset group origin so the bbox centroid lands at desiredWorldPos.
      // After transform: centroidWorld = groupPos + rot(centroid * scale).
      // We want centroidWorld = desiredWorldPos, so: groupPos = desiredWorldPos - rot(centroid * scale).
      const scaledCentroid = centroidLocal.clone()
        .multiplyScalar(scaleFactor)
        .applyQuaternion(desiredWorldQuat)
      const groupWorldPos = desiredWorldPos.clone().sub(scaledCentroid)

      const desiredWorldScale = new THREE.Vector3(scaleFactor, scaleFactor, scaleFactor)
      const desiredWorldMatrix = new THREE.Matrix4()
      desiredWorldMatrix.compose(groupWorldPos, desiredWorldQuat, desiredWorldScale)
      
      // Step 7: Convert desired world matrix to bone-local matrix
      // localMatrix = boneWorldMatrixInverse * desiredWorldMatrix
      if (!boneObject) return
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
      
      // Store in state so transforms persist — single batched write so isDirty
      // is cleared atomically and we only trigger one React render.
      const localEuler = new THREE.Euler().setFromQuaternion(localQuat)
      const localRotArr: [number, number, number] = [localEuler.x, localEuler.y, localEuler.z]
      updateBitTransform(
        instance.id,
        [localPos.x, localPos.y, localPos.z],
        localRotArr,
        [localScale.x, localScale.y, localScale.z]
      )

      // Signal that placement (including parenting + transform) is complete so
      // Viewport can safely blend the skeleton back to the idle animation.
      window.dispatchEvent(new CustomEvent('bitRunPlacementComplete'))
    } // end runPlacement
  }, [isParented, instance.isDirty, instance.id, instance.bitId, instance.metadata, boneObject, updateBitTransform])
  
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
      {/* position/rotation/scale are owned imperatively by the parenting and
          intelligent-placement effects. Declarative props here would overwrite
          the imperative values on every React render, causing large offsets. */}
      <Select enabled={isSelected}>
        <group
          ref={groupRef}
          onClick={handleClick}
          userData={{ instanceId: instance.id }}
        >
          <BitModel
            bit={{ ...bit, modelPath }}
            instanceId={instance.id}
            materialOverride={material}
          />
        </group>
      </Select>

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
