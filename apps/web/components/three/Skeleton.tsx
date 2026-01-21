'use client'

import { BipedalSkeletonV1, getAllJoints } from '@/lib/skeleton'
import { useAvatarStore } from '@/lib/avatarStore'
import { Vector3, Quaternion } from 'three'
import { ThreeEvent } from '@react-three/fiber'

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
  jointSize = 0.05,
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
  
  if (!visible) return null
  
  const skeleton = BipedalSkeletonV1
  const joints = getAllJoints(skeleton)
  
  // Get joint ID of selected instance
  const selectedJointId = selectedInstanceId 
    ? placedBits.find(b => b.id === selectedInstanceId)?.jointId 
    : null
  
  const handleJointClick = (jointId: string, event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    
    if (enablePlacement && selectedBitId) {
      // Place bit at this joint
      placeBit(selectedBitId, jointId)
    }
  }
  
  const handleJointPointerOver = (jointId: string, event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    if (enablePlacement && selectedBitId) {
      setHoveredJoint(jointId)
    }
  }
  
  const handleJointPointerOut = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    setHoveredJoint(null)
  }
  
  const getJointColor = (jointId: string) => {
    if (jointId === hoveredJointId) return '#FFD700' // Golden hover color
    if (jointId === selectedJointId) return '#FFA500' // Orange for selected bit's joint
    return jointColor // Default green
  }
  
  const getJointEmissive = (jointId: string) => {
    if (jointId === hoveredJointId || jointId === selectedJointId) {
      return jointId === hoveredJointId ? '#FFD700' : '#FFA500' // Golden/orange emissive
    }
    return '#000000'
  }
  
  const getEmissiveIntensity = (jointId: string) => {
    return (jointId === hoveredJointId || jointId === selectedJointId) ? 1.2 : 0
  }
  
  return (
    <group name="skeleton">
      {/* Render all joints as spheres with click handling */}
      {joints.map((joint) => (
        <mesh 
          key={joint.id} 
          position={joint.position}
          onClick={(e) => handleJointClick(joint.id, e)}
          onPointerOver={(e) => handleJointPointerOver(joint.id, e)}
          onPointerOut={handleJointPointerOut}
          onPointerMissed={() => setHoveredJoint(null)}
        >
          <sphereGeometry args={[jointSize, 16, 16]} />
          <meshStandardMaterial 
            color={getJointColor(joint.id)}
            emissive={getJointEmissive(joint.id)}
            emissiveIntensity={getEmissiveIntensity(joint.id)}
          />
        </mesh>
      ))}
      
      {/* Render bones as cylinders connecting parent-child joints */}
      {joints.map((joint) => {
        if (!joint.parent) return null
        
        const parent = skeleton.joints[joint.parent]
        if (!parent) return null
        
        // Calculate bone position (midpoint between joints)
        const midpoint = new Vector3()
          .addVectors(parent.position, joint.position)
          .multiplyScalar(0.5)
        
        // Calculate bone length and direction
        const boneVector = new Vector3().subVectors(joint.position, parent.position)
        const boneLength = boneVector.length()
        
        // Calculate rotation to align cylinder with bone direction
        const direction = boneVector.clone().normalize()
        const quaternion = new Quaternion()
        // Default cylinder orientation is along Y axis
        const up = new Vector3(0, 1, 0)
        quaternion.setFromUnitVectors(up, direction)
        
        return (
          <mesh 
            key={`bone-${joint.id}`}
            position={midpoint}
            quaternion={quaternion}
          >
            <cylinderGeometry args={[boneThickness, boneThickness, boneLength, 8]} />
            <meshStandardMaterial color={boneColor} />
          </mesh>
        )
      })}
    </group>
  )
}
