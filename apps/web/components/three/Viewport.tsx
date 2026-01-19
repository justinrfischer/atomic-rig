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
  const [showTestBit, setShowTestBit] = useState(false)
  const [testMaterialId, setTestMaterialId] = useState('default')
  
  const { placedBits } = useAvatarStore()
  
  // Get a test bit (helmet for head)
  const testBit = getBit('damaged-helmet')
  const testMaterial = getMaterial(testMaterialId)
  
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
        <button
          onClick={() => setShowTestBit(!showTestBit)}
          className={`px-3 py-1.5 text-sm rounded ${
            showTestBit 
              ? 'bg-blue-600 text-white' 
              : 'bg-gray-700 text-gray-300'
          } hover:opacity-80 transition-opacity`}
        >
          Test Bit
        </button>
        
        {/* Material Selector for Test Bit */}
        {showTestBit && (
          <select
            value={testMaterialId}
            onChange={(e) => setTestMaterialId(e.target.value)}
            className="px-3 py-1.5 text-sm rounded bg-gray-700 text-gray-300 border border-gray-600 focus:border-blue-500 focus:outline-none"
          >
            <option value="default">Default (Original)</option>
            <option value="steel">Steel</option>
            <option value="chrome">Chrome</option>
            <option value="brass">Brass</option>
            <option value="rusted-metal">Rusted Metal</option>
            <option value="glossy-red">Glossy Red</option>
            <option value="matte-black">Matte Black</option>
            <option value="neon-blue">Neon Blue</option>
            <option value="gold">Gold</option>
          </select>
        )}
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
        
        {/* Test Bit Loading */}
        {showTestBit && testBit && (
          <Suspense fallback={null}>
            <BitModel 
              bit={testBit} 
              position={[0, 1.7, 0]} 
              scale={0.3}
              materialOverride={testMaterial}
            />
          </Suspense>
        )}
        
        <Grid args={[10, 10]} />
        
        {/* Controls */}
        <OrbitControls />
      </Canvas>
    </div>
  )
}
