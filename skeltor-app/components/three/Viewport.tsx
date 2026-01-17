'use client'

import { Canvas } from '@react-three/fiber'
import { OrbitControls, Grid } from '@react-three/drei'

function RotatingCube() {
  return (
    <mesh>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color="orange" />
    </mesh>
  )
}

export default function Viewport() {
  return (
    <div className="flex-1 bg-gray-950">
      <Canvas camera={{ position: [3, 3, 3], fov: 50 }}>
        {/* Lighting */}
        <ambientLight intensity={0.5} />
        <directionalLight position={[10, 10, 5]} intensity={1} />
        
        {/* 3D Content */}
        <RotatingCube />
        <Grid args={[10, 10]} />
        
        {/* Controls */}
        <OrbitControls />
      </Canvas>
    </div>
  )
}
