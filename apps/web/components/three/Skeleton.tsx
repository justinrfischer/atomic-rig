'use client'

import { useEffect, useState, useRef } from 'react'
import { initializeSkeleton, getActiveSkeleton, setBoneObjects, getBoneObject, type SkeletonData } from '@/lib/skeleton'
import { useAvatarStore } from '@/lib/avatarStore'
import { Vector3, Quaternion, SkinnedMesh, Object3D, Matrix4 } from 'three'
import { ThreeEvent, useLoader, useFrame } from '@react-three/fiber'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as THREE from 'three'
import * as AnimationManager from '@/lib/animationManager'
import { loadAllAnimations } from '@/lib/animationLoader'
import { DRAG_DROP_TRANSITION_DURATION } from './Viewport'

interface SkeletonProps {
  visible?: boolean
  jointSize?: number
  boneThickness?: number
  jointColor?: string
  boneColor?: string
  enablePlacement?: boolean
  showJointHandles?: boolean
}

export default function Skeleton({
  visible = true,
  jointSize = 0.03,
  boneThickness = 0.015,
  jointColor = '#00ff88',
  boneColor = '#888888',
  enablePlacement = true,
  showJointHandles = true
}: SkeletonProps) {
  const { 
    selectedBitId, 
    placeBit, 
    hoveredJointId, 
    setHoveredJoint,
    selectedInstanceId,
    placedBits,
    isDraggingBit,
    dragHoveredBone
  } = useAvatarStore()
  
  // State for loaded skeleton data
  const [skeletonData, setSkeletonData] = useState<SkeletonData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [animationInitialized, setAnimationInitialized] = useState(false)
  
  // Load skeleton on mount
  useEffect(() => {
    initializeSkeleton()
      .then((data) => {
        setSkeletonData(data)
        setLoadError(null)
      })
      .catch((error) => {
        console.error('Failed to load skeleton:', error)
        setLoadError(error.message || 'Failed to load skeleton')
      })
    
    // Cleanup on unmount
    return () => {
      AnimationManager.dispose()
    }
  }, [])
  
  // Load Mixamo GLB mesh - useLoader cannot be in try-catch
  // Use Suspense boundary in parent component to handle loading states
  const gltf = skeletonData ? useLoader(GLTFLoader, '/models/skeleton/mixamo_skel.glb') : null
  
  // Initialize animation system after GLTF is loaded
  useEffect(() => {
    if (!gltf || animationInitialized) return
    
    // Log all children to find the actual mesh
    let armature: THREE.Object3D | null = null
    gltf.scene.traverse((child: any) => {
      if (child.isMesh || child.isSkinnedMesh) {
        console.log('  - Mesh found:', child.name, 'Type:', child.type, 'Transform:', {
          position: `${child.position.x}, ${child.position.y}, ${child.position.z}`,
          rotation: `${child.rotation.x}, ${child.rotation.y}, ${child.rotation.z}`,
          scale: `${child.scale.x}, ${child.scale.y}, ${child.scale.z}`
        })
      }
      if (child.type === 'Object3D' && child.children.length > 0) {
        console.log('  - Object3D:', child.name, 'Transform:', {
          position: `${child.position.x}, ${child.position.y}, ${child.position.z}`,
          rotation: `${child.rotation.x}, ${child.rotation.y}, ${child.rotation.z}`,
          scale: `${child.scale.x}, ${child.scale.y}, ${child.scale.z}`
        })
        // Find and fix Armature rotation
        if (child.name === 'Armature') {
          armature = child
        }
      }
    })
    
    // Fix Armature orientation
    if (armature) {
      const a: any = armature
      if (a.rotation && typeof a.rotation.set === 'function') {
        a.rotation.set(0, 0, 0)
      }
    }
    
    // Get all bone objects from the GLTF scene and match with skeletonData bone names
    const boneObjectMap = new Map()
    
    // Traverse the entire scene to find all Bone objects
    gltf.scene.traverse((object: any) => {
      // Check if this is a bone by checking if it's in our skeletonData
      if (skeletonData && skeletonData.bones[object.name]) {
        boneObjectMap.set(object.name, object)
      }
      
      // Also check for bones with mixamorig prefix
      if (object.name && object.name.startsWith('mixamorig')) {
        const strippedName = object.name.replace(/^mixamorig/, '')
        if (skeletonData && skeletonData.bones[strippedName]) {
          // Store both with original and stripped names
          boneObjectMap.set(object.name, object)
          boneObjectMap.set(strippedName, object)
        }
      }
    })
    
    // Store bone objects synchronously
    setBoneObjects(boneObjectMap)
    
    // Find the root object to attach animations to
    // Since there's no SkinnedMesh, we'll use the scene root with bones
    let animationRoot: Object3D | null = null
    
    // Try to find SkinnedMesh first
    gltf.scene.traverse((object: any) => {
      if (object.isSkinnedMesh && !animationRoot) {
        animationRoot = object as SkinnedMesh
      }
    })
    
    // If no SkinnedMesh, use the scene itself or Armature
    if (!animationRoot) {
      gltf.scene.traverse((object: any) => {
        if (object.name === 'Armature' && !animationRoot) {
          animationRoot = object
        }
      })
    }
    
    // Fallback to scene root
    if (!animationRoot) {
      animationRoot = gltf.scene
    }
    
    // Load FBX animations asynchronously
    loadAllAnimations()
      .then((animations) => {
        if (animations.length === 0) {
          return
        }
        
        // Initialize animation mixer with loaded animations
        const success = AnimationManager.initAnimationMixer(animationRoot as any, animations)
        
        if (success) {
          // Auto-play first idle animation
          const idleAnim = animations.find(a => 
            a.name.toLowerCase().includes('idle')
          )
          const firstAnim = idleAnim || animations[0]
          
          AnimationManager.playAnimation(firstAnim.name)
          setAnimationInitialized(true)
        }
      })
      .catch((error) => {
        console.error('Failed to load FBX animations:', error)
      })
  }, [gltf, animationInitialized])
  
  // Update animation mixer every frame
  useFrame((state, delta) => {
    AnimationManager.updateAnimation(delta)
  })
  
  if (!visible) return null
  
  // Show loading state
  if (!skeletonData) {
    if (loadError) {
      console.error('Skeleton load error:', loadError)
      return null
    }
    return null // Loading...
  }
  
  // Get bone names from skeleton data
  const boneNames = skeletonData.boneNames
  
  // Get joint ID of selected instance
  const selectedJointId = selectedInstanceId 
    ? placedBits.find(b => b.id === selectedInstanceId)?.jointId 
    : null
  
  const handleBoneClick = (boneId: string, event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    
    if (enablePlacement && selectedBitId) {
      // Place bit at this bone
      placeBit(selectedBitId, boneId)
    }
  }
  
  const handleBonePointerOver = (boneId: string, event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    if (enablePlacement && selectedBitId) {
      setHoveredJoint(boneId)
    }
  }
  
  const handleBonePointerOut = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    setHoveredJoint(null)
  }
  
  const getBoneColor = (boneId: string) => {
    // Drag-and-drop highlighting takes priority
    if (isDraggingBit && boneId === dragHoveredBone) return '#00FF00' // Bright green drop target
    if (isDraggingBit) return '#44AAFF' // Light blue: all bones are potential targets
    if (boneId === hoveredJointId) return '#FFD700' // Golden hover color
    if (boneId === selectedJointId) return '#FFA500' // Orange for selected bit's joint
    return jointColor // Default green
  }
  
  const getBoneEmissive = (boneId: string) => {
    if (isDraggingBit && boneId === dragHoveredBone) return '#00FF00'
    if (isDraggingBit) return '#44AAFF'
    if (boneId === hoveredJointId || boneId === selectedJointId) {
      return boneId === hoveredJointId ? '#FFD700' : '#FFA500' // Golden/orange emissive
    }
    return '#000000'
  }
  
  const getEmissiveIntensity = (boneId: string) => {
    if (isDraggingBit && boneId === dragHoveredBone) return 2.0
    if (isDraggingBit) return 0.6
    return (boneId === hoveredJointId || boneId === selectedJointId) ? 1.2 : 0
  }
  
  // Show joint handles when dragging even if normally hidden
  const shouldShowHandles = showJointHandles || isDraggingBit
  
  return (
    <group name="skeleton">
      {/* Render the actual skeleton mesh with animations */}
      {gltf && <primitive object={gltf.scene} />}
      
      {/* Render bone connections as cylinders */}
      {boneNames.map((boneName: string) => {
        const bone = skeletonData.bones[boneName]
        if (!bone || !bone.parent) return null
        
        const parentBoneObject = getBoneObject(bone.parent)
        const childBoneObject = getBoneObject(boneName)
        if (!parentBoneObject || !childBoneObject) return null
        
        return (
          <BoneConnection
            key={`connection-${boneName}`}
            parentBone={parentBoneObject}
            childBone={childBoneObject}
            thickness={boneThickness}
            color={boneColor}
          />
        )
      })}
      
      {/* Render selection spheres at each bone position */}
      {shouldShowHandles && boneNames.map((boneName: string) => {
        const bone = skeletonData.bones[boneName]
        if (!bone) return null
        
        const boneObject = getBoneObject(boneName)
        if (!boneObject) return null
        
        // Use half size for hand and finger bones due to density
        const isHandBone = boneName.includes('Hand') || boneName.includes('Thumb') || 
                          boneName.includes('Index') || boneName.includes('Middle') || 
                          boneName.includes('Ring') || boneName.includes('Pinky')
        const baseSize = isHandBone ? jointSize * 0.5 : jointSize
        // Calculate target scale multiplier for spring animation
        let targetScale = 1.0
        if (isDraggingBit) {
          targetScale = boneName === dragHoveredBone ? 3.0 : 1.8
        }
        
        return (
          <BoneVisualizer
            key={boneName}
            boneName={boneName}
            boneObject={boneObject}
            baseSize={baseSize}
            targetScale={targetScale}
            color={getBoneColor(boneName)}
            emissive={getBoneEmissive(boneName)}
            emissiveIntensity={getEmissiveIntensity(boneName)}
            onBoneClick={handleBoneClick}
            onBonePointerOver={handleBonePointerOver}
            onBonePointerOut={handleBonePointerOut}
            onPointerMissed={() => setHoveredJoint(null)}
          />
        )
      })}
    </group>
  )
}

// Component to visualize individual bones with proper parenting
function BoneVisualizer({
  boneName,
  boneObject,
  baseSize,
  targetScale,
  color,
  emissive,
  emissiveIntensity,
  onBoneClick,
  onBonePointerOver,
  onBonePointerOut,
  onPointerMissed
}: {
  boneName: string
  boneObject: Object3D
  baseSize: number
  targetScale: number  // 1.0 normal, 1.8 during drag, 3.0 when hovered drop target
  color: string
  emissive: string
  emissiveIntensity: number
  onBoneClick: (boneId: string, event: ThreeEvent<MouseEvent>) => void
  onBonePointerOver: (boneId: string, event: ThreeEvent<PointerEvent>) => void
  onBonePointerOut: (event: ThreeEvent<PointerEvent>) => void
  onPointerMissed: () => void
}) {
  const meshRef = useRef<THREE.Mesh>(null)
  const baseScaleRef = useRef(new THREE.Vector3(1, 1, 1))
  const currentAnimScale = useRef(1.0)
  const scaleTransition = useRef<{ from: number; to: number; elapsed: number } | null>(null)
  const prevTargetScale = useRef(targetScale)
  
  useEffect(() => {
    if (!meshRef.current || !boneObject) return
    
    // Parent to bone first
    boneObject.add(meshRef.current)
    
    // Tag mesh with userData so raycaster can identify bone handles
    meshRef.current.userData = { isBoneHandle: true, boneName }
    
    // Now set transforms in bone's local space
    boneObject.updateMatrixWorld(true)
    const boneWorldScale = new THREE.Vector3()
    boneObject.getWorldScale(boneWorldScale)
    
    // Calculate local scale to maintain desired world scale of 1.0
    const localScale = new THREE.Vector3(
      1.0 / boneWorldScale.x,
      1.0 / boneWorldScale.y,
      1.0 / boneWorldScale.z
    )
    
    // Position at bone's origin (local 0,0,0)
    meshRef.current.position.set(0, 0, 0)
    meshRef.current.quaternion.identity()
    meshRef.current.scale.copy(localScale)
    baseScaleRef.current.copy(localScale)
    
    return () => {
      if (meshRef.current) {
        meshRef.current.removeFromParent()
      }
    }
  }, [boneObject, boneName])
  
  // Animate scale: linear interpolation completing in exactly DRAG_DROP_TRANSITION_DURATION
  useFrame((_, delta) => {
    if (!meshRef.current) return
    
    // Detect target change and start a new transition
    if (targetScale !== prevTargetScale.current) {
      scaleTransition.current = { from: currentAnimScale.current, to: targetScale, elapsed: 0 }
      prevTargetScale.current = targetScale
    }
    
    const tr = scaleTransition.current
    if (tr) {
      tr.elapsed += delta
      const progress = Math.min(1, tr.elapsed / DRAG_DROP_TRANSITION_DURATION)
      currentAnimScale.current = tr.from + (tr.to - tr.from) * progress
      if (progress >= 1) scaleTransition.current = null
    }
    
    // Apply animated scale on top of base scale (which compensates for bone world scale)
    const s = currentAnimScale.current
    meshRef.current.scale.set(
      baseScaleRef.current.x * s,
      baseScaleRef.current.y * s,
      baseScaleRef.current.z * s
    )
  })
  
  return (
    <mesh 
      ref={meshRef}
      onClick={(e) => onBoneClick(boneName, e)}
      onPointerOver={(e) => onBonePointerOver(boneName, e)}
      onPointerOut={onBonePointerOut}
      onPointerMissed={onPointerMissed}
    >
      <sphereGeometry args={[baseSize, 16, 16]} />
      <meshStandardMaterial 
        color={color}
        emissive={emissive}
        emissiveIntensity={emissiveIntensity}
      />
    </mesh>
  )
}

// Component to visualize bone connections with cylinders
function BoneConnection({
  parentBone,
  childBone,
  thickness,
  color
}: {
  parentBone: Object3D
  childBone: Object3D
  thickness: number
  color: string
}) {
  const meshRef = useRef<THREE.Mesh>(null)
  
  useEffect(() => {
    if (!meshRef.current || !parentBone || !childBone) return
    
    // Parent cylinder to parent bone
    parentBone.add(meshRef.current)
    
    // Calculate child bone's position in parent bone's local space
    parentBone.updateMatrixWorld(true)
    childBone.updateMatrixWorld(true)
    
    const childWorldPos = new THREE.Vector3()
    childBone.getWorldPosition(childWorldPos)
    
    // Convert child's world position to parent's local space
    const childLocalPos = parentBone.worldToLocal(childWorldPos.clone())
    
    // Calculate distance and direction
    const distance = childLocalPos.length()
    
    // Position cylinder at midpoint between parent (0,0,0) and child
    meshRef.current.position.copy(childLocalPos).multiplyScalar(0.5)
    
    // Orient cylinder to point from parent to child
    const direction = childLocalPos.clone().normalize()
    const up = new THREE.Vector3(0, 1, 0)
    const quaternion = new THREE.Quaternion()
    quaternion.setFromUnitVectors(up, direction)
    meshRef.current.quaternion.copy(quaternion)
    
    // Scale cylinder to reach from parent to child
    meshRef.current.scale.set(1, distance, 1)
    
    return () => {
      if (meshRef.current) {
        meshRef.current.removeFromParent()
      }
    }
  }, [parentBone, childBone])
  
  return (
    <mesh ref={meshRef}>
      <cylinderGeometry args={[thickness * 10, thickness * 10, 1, 8]} />
      <meshStandardMaterial color={color} />
    </mesh>
  )
}
