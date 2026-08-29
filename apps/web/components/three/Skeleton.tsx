'use client'

import { useEffect, useState, useRef } from 'react'
import { setActiveSkeleton, setBoneObjects, getBoneObject, resetSkeleton, type SkeletonData } from '@/lib/skeleton'
import { extractSkeletonFromGLTF } from '@/lib/skeletonLoader'
import { setSkeletonGLTFScene, setSkeletonArmatureOriginalQuat } from '@/lib/glbExport'
import { useAvatarStore } from '@/lib/avatarStore'
import { Vector3, Quaternion, SkinnedMesh, Object3D, Matrix4 } from 'three'
import { ThreeEvent, useLoader, useFrame } from '@react-three/fiber'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as THREE from 'three'
import * as AnimationManager from '@/lib/animationManager'
import { loadAllAnimations } from '@/lib/animationLoader'
import { assetUrl } from '@/lib/assetUrl'

interface SkeletonProps {
  showHelpers?: boolean
  jointSize?: number
  boneThickness?: number
  jointColor?: string
  boneColor?: string
  enablePlacement?: boolean
  showJointHandles?: boolean
}

export default function Skeleton({
  showHelpers = true,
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
    placedBits
  } = useAvatarStore()
  
  // State for loaded skeleton data
  const [skeletonData, setSkeletonData] = useState<SkeletonData | null>(null)
  const [animationInitialized, setAnimationInitialized] = useState(false)
  // True once setBoneObjects() has been called — gates helper rendering so
  // BoneVisualizer / BoneConnection components don't render with null boneObjects.
  const [bonesReady, setBonesReady] = useState(false)

  // The GLB is loaded ONCE here via R3F's Suspense-aware useLoader.
  // This suspends the component until the file is ready — no second HTTP request.
  const gltf = useLoader(GLTFLoader, assetUrl('/models/skeleton/mixamo_skel.glb'))

  // Cleanup on unmount — reset module-level skeleton state so that the next
  // Skeleton instance (after a Viewport remount) starts fresh.
  useEffect(() => {
    return () => {
      AnimationManager.dispose()
      setSkeletonGLTFScene(null)
      setSkeletonArmatureOriginalQuat(null)
      resetSkeleton()
    }
  }, [])
  
  // ── Effect 1: Skeleton init + bone mapping ───────────────────────────────
  // Runs once when the GLTF is available (after useLoader's Suspense resolves).
  // Extracts skeleton data SYNCHRONOUSLY from the already-loaded scene —
  // no second HTTP request — then immediately sets up bone objects so that
  // BoneVisualizer / BoneConnection render in the very next frame.
  useEffect(() => {
    if (!gltf) return

    // Fix Armature orientation for runtime animation compatibility.
    // Store the original quaternion BEFORE resetting so the FBX export
    // pipeline can bake it back into root bone positions (Z-up → Y-up fix).
    gltf.scene.traverse((child: any) => {
      if (child.name === 'Armature' && child.rotation?.set) {
        setSkeletonArmatureOriginalQuat(child.quaternion.clone())
        child.rotation.set(0, 0, 0)
      }
    })

    // Extract skeleton hierarchy from the already-loaded GLTF (synchronous, no HTTP)
    const data = extractSkeletonFromGLTF(gltf)
    setActiveSkeleton(data)  // module singleton — makes getBone() work for all callers
    setSkeletonData(data)    // React state — enables render in this component

    // Build bone object map. Primary path: read skeleton.bones from a SkinnedMesh —
    // more reliable than scene traversal because Three.js may not place all Bone
    // objects as traversable scene children when a SkinnedMesh is present.
    const boneObjectMap = new Map()

    function registerBone(bone: any) {
      if (!bone.name) return
      boneObjectMap.set(bone.name, bone)
      // Also register under the stripped name (mixamorig: / mixamorig_) so
      // TransformableBit can look up bones by either naming convention.
      if (bone.name.startsWith('mixamorig')) {
        const stripped = bone.name.replace(/^mixamorig[_:]/, '')
        if (stripped && !boneObjectMap.has(stripped)) {
          boneObjectMap.set(stripped, bone)
        }
      }
    }

    gltf.scene.traverse((object: any) => {
      if (object.isSkinnedMesh && object.skeleton) {
        object.skeleton.bones.forEach(registerBone)
      }
    })

    // Fallback 1: bones flagged as Bone in the scene graph
    if (boneObjectMap.size === 0) {
      gltf.scene.traverse((object: any) => {
        if (object.isBone) registerBone(object)
      })
    }

    // Fallback 2: Armature children (Object3D-typed bones, mirrors extractSkeletonFromGLTF)
    if (boneObjectMap.size === 0) {
      gltf.scene.traverse((object: any) => {
        if (object.name === 'Armature' || object.type === 'Object3D') {
          object.traverse((child: any) => {
            if (child === object || child.type === 'Group' || child.type === 'Scene') return
            if (child.name && child.name !== 'Armature' && child.name !== 'Scene') {
              registerBone(child)
            }
          })
        }
      })
    }

    if (boneObjectMap.size === 0) {
      console.error('[Skeleton] No bones found in skeleton GLB — waitForSkeleton() will time out. Check that mixamo_skel.glb contains a SkinnedMesh or Bone objects.')
    }

    setBoneObjects(boneObjectMap)       // sets module map + dispatches skeletonBoneObjectsReady
    setSkeletonGLTFScene(gltf.scene)
    setBonesReady(true)                 // gates BoneVisualizer / BoneConnection render
  }, [gltf])

  // ── Effect 2: Animation init ──────────────────────────────────────────────
  // Runs once after GLTF is loaded. Does not need skeletonData.
  useEffect(() => {
    if (!gltf || animationInitialized) return

    let animationRoot: Object3D | null = null
    gltf.scene.traverse((object: any) => {
      if (object.isSkinnedMesh && !animationRoot) animationRoot = object as SkinnedMesh
    })
    if (!animationRoot) {
      gltf.scene.traverse((object: any) => {
        if (object.name === 'Armature' && !animationRoot) animationRoot = object
      })
    }
    if (!animationRoot) animationRoot = gltf.scene

    loadAllAnimations()
      .then((animations) => {
        if (animations.length === 0) return
        const success = AnimationManager.initAnimationMixer(animationRoot as any, animations)
        if (success) {
          const idleAnim = animations.find(a => a.name.toLowerCase().includes('idle'))
          AnimationManager.playAnimation((idleAnim || animations[0]).name)
          // Wait one rAF so the animation mixer has updated bone transforms
          // before making the skeleton visible (prevents a single flat-pose frame).
          requestAnimationFrame(() => setAnimationInitialized(true))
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
  
  // skeletonData is set synchronously from the GLTF in Effect 1.
  // It's null only for the one render between useLoader resolving and the effect
  // firing, which is imperceptible to the user.
  if (!skeletonData) return null
  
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
    if (boneId === hoveredJointId) return '#FFD700' // Golden hover color
    if (boneId === selectedJointId) return '#FFA500' // Orange for selected bit's joint
    return jointColor // Default green
  }
  
  const getBoneEmissive = (boneId: string) => {
    if (boneId === hoveredJointId || boneId === selectedJointId) {
      return boneId === hoveredJointId ? '#FFD700' : '#FFA500'
    }
    return '#000000'
  }
  
  const getEmissiveIntensity = (boneId: string) => {
    return (boneId === hoveredJointId || boneId === selectedJointId) ? 1.2 : 0
  }
  
  return (
    <group name="skeleton">
      {/* Render the actual skeleton mesh with animations.
          Hidden until the idle animation is initialized so the wrong Z-up
          bind pose (lying flat) is never visible at startup. */}
      {gltf && <primitive object={gltf.scene} visible={animationInitialized} />}

      {/* Render bone connections as cylinders — only once bone objects exist.
          Controlled by showHelpers (isBoneHelper tag mirrors glbExport stripHelperGeometry). */}
      {bonesReady && showHelpers && boneNames.map((boneName: string) => {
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

      {/* Render selection spheres at each bone position — only once bone objects exist.
          Controlled independently by showJointHandles (showHelpers does not gate these
          since they serve an interactive/functional role for bone selection). */}
      {bonesReady && showJointHandles && boneNames.map((boneName: string) => {
        const bone = skeletonData.bones[boneName]
        if (!bone) return null
        
        const boneObject = getBoneObject(boneName)
        if (!boneObject) return null
        
        // Use half size for hand and finger bones due to density
        const isHandBone = boneName.includes('Hand') || boneName.includes('Thumb') || 
                          boneName.includes('Index') || boneName.includes('Middle') || 
                          boneName.includes('Ring') || boneName.includes('Pinky')
        const baseSize = isHandBone ? jointSize * 0.5 : jointSize
        
        return (
          <BoneVisualizer
            key={boneName}
            boneName={boneName}
            boneObject={boneObject}
            baseSize={baseSize}
            defaultColor={jointColor}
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
  defaultColor,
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
  defaultColor: string
  color: string
  emissive: string
  emissiveIntensity: number
  onBoneClick: (boneId: string, event: ThreeEvent<MouseEvent>) => void
  onBonePointerOver: (boneId: string, event: ThreeEvent<PointerEvent>) => void
  onBonePointerOut: (event: ThreeEvent<PointerEvent>) => void
  onPointerMissed: () => void
}) {
  const meshRef = useRef<THREE.Mesh>(null)
  const matRef = useRef<THREE.MeshStandardMaterial>(null)
  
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
    
    return () => {
      if (meshRef.current) {
        meshRef.current.removeFromParent()
      }
    }
  }, [boneObject, boneName])
  
  // Imperative drag highlighting — updates Three.js material directly, NO React re-render
  useEffect(() => {
    const unsub = useAvatarStore.subscribe((state, prev) => {
      const mat = matRef.current
      if (!mat) return
      
      // Only act when drag state actually changed
      const dragChanged = state.isDraggingBit !== prev.isDraggingBit
      const hoverChanged = state.dragHoveredBone !== prev.dragHoveredBone
      if (!dragChanged && !hoverChanged) return
      
      if (state.isDraggingBit) {
        if (state.dragHoveredBone === boneName) {
          mat.color.set('#00FF00')
          mat.emissive.set('#00FF00')
          mat.emissiveIntensity = 2.0
        } else {
          mat.color.set('#44AAFF')
          mat.emissive.set('#44AAFF')
          mat.emissiveIntensity = 0.6
        }
      } else {
        // Drag ended — restore to default (React-managed) color
        mat.color.set(defaultColor)
        mat.emissive.set('#000000')
        mat.emissiveIntensity = 0
      }
    })
    return unsub
  }, [boneName, defaultColor])
  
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
        ref={matRef}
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
    
    // Tag as helper geometry so GLB export can strip it
    meshRef.current.userData = { isBoneHelper: true }
    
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
