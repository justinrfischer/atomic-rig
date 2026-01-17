'use client'

import { useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, Grid, Environment } from '@react-three/drei'
import Skeleton from './Skeleton'

export default function Viewport() {
  const [showSkeleton, setShowSkeleton] = useState(true)
  const [showEnvironment, setShowEnvironment] = useState(true)
  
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
        <Skeleton visible={showSkeleton} />
        <Grid args={[10, 10]} />
        
        {/* Controls */}
        <OrbitControls />
      </Canvas>
    </div>
  )
}
