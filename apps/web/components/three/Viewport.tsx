'use client'

import { useState, Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, Grid, Environment } from '@react-three/drei'
import Skeleton from './Skeleton'
import BitModel from './BitModel'
import { getBit } from '@/lib/bitCatalog'
import { getMaterial } from '@/lib/materials'
import { getJoint, BipedalSkeletonV1 } from '@/lib/skeleton'
import { useAvatarStore } from '@/lib/avatarStore'

export default function Viewport() {
  const [showSkeleton, setShowSkeleton] = useState(true)
  const [showEnvironment, setShowEnvironment] = useState(true)
  
  const { placedBits } = useAvatarStore()
  
  return (
    <div className="flex-1 bg-gray-950 relative">
      {/* Viewport Controls */}
      <div className="absolute top-4 right-4 z-10 flex gap-2">
        <button
          onClick={() => setShowSkeleton(!showSkeleton)}
          className={`px-3 py-1.5 text-sm rounded ${
            showSkeleton 
              ? 'bg-blue-600 text-white' 
              : 'bg-gray-700 text-gray-300'
          } hover:opacity-80 transition-opacity`}
        >
          Skeleton
        </button>
        <button
          onClick={() => setShowEnvironment(!showEnvironment)}
          className={`px-3 py-1.5 text-sm rounded ${
            showEnvironment 
              ? 'bg-blue-600 text-white' 
              : 'bg-gray-700 text-gray-300'
          } hover:opacity-80 transition-opacity`}
        >
          Environment
        </button>
      </div>
      
      <Canvas camera={{ position: [2, 3.0, 2], fov: 50 }}>
        {/* Lighting */}
        <ambientLight intensity={0.3} />
        <directionalLight 
          position={[5, 5, 5]} 
          intensity={0.8}
          castShadow
          shadow-mapSize={[1024, 1024]}
        />
        <directionalLight position={[-5, 3, -5]} intensity={0.3} />
        
        {/* HDRI Environment */}
        {showEnvironment && (
          <Environment
            preset="city"
            background={false}
            blur={0.5}
          />
        )}
        
        {/* 3D Content */}
        <Skeleton visible={showSkeleton} enablePlacement={true} />
        
        {/* Render Placed Bits */}
        {placedBits.map((instance) => {
          const bit = getBit(instance.bitId)
          const joint = getJoint(BipedalSkeletonV1, instance.jointId)
          const material = getMaterial(instance.materialId)
          
          if (!bit || !joint) return null
          
          return (
            <Suspense key={instance.id} fallback={null}>
              <group position={joint.position}>
                <BitModel
                  bit={bit}
                  scale={instance.scale}
                  rotation={instance.rotation}
                  materialOverride={material}
                />
              </group>
            </Suspense>
          )
        })}
        
        <Grid args={[10, 10]} />
        
        {/* Controls */}
        <OrbitControls />
      </Canvas>
    </div>
  )
}
