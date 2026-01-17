'use client'

import { BipedalSkeletonV1, getAllJoints } from '@/lib/skeleton'
import { Vector3, Quaternion } from 'three'

interface SkeletonProps {
  visible?: boolean
  jointSize?: number
  boneThickness?: number
  jointColor?: string
  boneColor?: string
}

export default function Skeleton({
  visible = true,
  jointSize = 0.03,
  boneThickness = 0.015,
  jointColor = '#00ff88',
  boneColor = '#888888'
}: SkeletonProps) {
  if (!visible) return null
  
  const skeleton = BipedalSkeletonV1
  const joints = getAllJoints(skeleton)
  
  return (
    <group name="skeleton">
      {/* Render all joints as spheres */}
      {joints.map((joint) => (
        <mesh key={joint.id} position={joint.position}>
          <sphereGeometry args={[jointSize, 16, 16]} />
          <meshStandardMaterial color={jointColor} />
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
