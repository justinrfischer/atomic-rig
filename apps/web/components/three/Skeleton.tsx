'use client'

import { useEffect, useState } from 'react'
import { initializeSkeleton, getActiveSkeleton, type SkeletonData } from '@/lib/skeleton'
import { useAvatarStore } from '@/lib/avatarStore'
import { Vector3, Quaternion } from 'three'
import { ThreeEvent, useLoader } from '@react-three/fiber'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

interface SkeletonProps {
  visible?: boolean
  jointSize?: number
  boneThickness?: number
  jointColor?: string
  boneColor?: string
  enablePlacement?: boolean
}

export default function Skeleton({
  visible = true,
  jointSize = 0.03,
  boneThickness = 0.015,
  jointColor = '#00ff88',
  boneColor = '#888888',
  enablePlacement = true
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
  const [loadError, setLoadError] = useState<string | null>(null)
  
  // Load skeleton on mount
  useEffect(() => {
    console.log('[Skeleton.tsx] Initializing skeleton...')
    initializeSkeleton()
      .then((data) => {
        console.log('[Skeleton.tsx] Skeleton loaded successfully:', data.boneNames.length, 'bones')
        setSkeletonData(data)
        setLoadError(null)
      })
      .catch((error) => {
        console.error('[Skeleton.tsx] Failed to load skeleton:', error)
        setLoadError(error.message || 'Failed to load skeleton')
      })
  }, [])
  
  // Load Mixamo GLB mesh - useLoader cannot be in try-catch
  // Use Suspense boundary in parent component to handle loading states
  const gltf = skeletonData ? useLoader(GLTFLoader, '/models/skeleton/mixamo_skel.glb') : null
  
  if (!visible) return null
  
  // Show loading state
  if (!skeletonData) {
    if (loadError) {
      console.error('[Skeleton.tsx] Skeleton load error:', loadError)
      return null
    }
    return null // Loading...
  }
  
  // Get bone names from skeleton data
  const boneNames = skeletonData.boneNames
  
  console.log('[Skeleton.tsx] Rendering skeleton with', boneNames.length, 'bones')
  console.log('[Skeleton.tsx] First 5 bones:', boneNames.slice(0, 5))
  console.log('[Skeleton.tsx] Sample bone data:', skeletonData.bones[boneNames[0]])
  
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
      return boneId === hoveredJointId ? '#FFD700' : '#FFA500' // Golden/orange emissive
    }
    return '#000000'
  }
  
  const getEmissiveIntensity = (boneId: string) => {
    return (boneId === hoveredJointId || boneId === selectedJointId) ? 1.2 : 0
  }
  
  // Log GLB loading
  if (gltf) {
    console.log('[Skeleton.tsx] GLB loaded, scene:', gltf.scene, 'children:', gltf.scene.children.length)
  }
  
  return (
    <group name="skeleton">
      {/* Note: GLB file only contains bone armature, no mesh geometry */}
      {/* We render visual elements (spheres and lines) ourselves */}
      
      {/* Render bone connections as lines */}
      {boneNames.map((boneName: string) => {
        const bone = skeletonData.bones[boneName]
        if (!bone || !bone.parent) return null
        
        const parentBone = skeletonData.bones[bone.parent]
        if (!parentBone) return null
        
        return (
          <line key={`line-${boneName}`}>
            <bufferGeometry>
              <bufferAttribute
                attach="attributes-position"
                count={2}
                array={new Float32Array([
                  parentBone.position.x, parentBone.position.y, parentBone.position.z,
                  bone.position.x, bone.position.y, bone.position.z
                ])}
                itemSize={3}
              />
            </bufferGeometry>
            <lineBasicMaterial color={boneColor} linewidth={boneThickness} />
          </line>
        )
      })}
      
      {/* Render selection spheres at each bone position */}
      {boneNames.map((boneName: string) => {
        const bone = skeletonData.bones[boneName]
        if (!bone) return null
        
        // Use half size for hand and finger bones due to density
        const isHandBone = boneName.includes('Hand') || boneName.includes('Thumb') || 
                          boneName.includes('Index') || boneName.includes('Middle') || 
                          boneName.includes('Ring') || boneName.includes('Pinky')
        const sphereSize = isHandBone ? jointSize * 0.5 : jointSize
        
        return (
          <mesh 
            key={boneName} 
            position={bone.position}
            onClick={(e) => handleBoneClick(boneName, e)}
            onPointerOver={(e) => handleBonePointerOver(boneName, e)}
            onPointerOut={handleBonePointerOut}
            onPointerMissed={() => setHoveredJoint(null)}
          >
            <sphereGeometry args={[sphereSize, 16, 16]} />
            <meshStandardMaterial 
              color={getBoneColor(boneName)}
              emissive={getBoneEmissive(boneName)}
              emissiveIntensity={getEmissiveIntensity(boneName)}
            />
          </mesh>
        )
      })}
    </group>
  )
}
