'use client'

import { Canvas } from '@react-three/fiber'
import { OrbitControls, Grid } from '@react-three/drei'

function RotatingCube() {
  return (
    <mesh rotation={[0.5, 0.5, 0]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color="orange" />
    </mesh>
  )
}

export default function Home() {
  return (
    <main className="w-screen h-screen bg-gray-900">
      <div className="absolute top-4 left-4 z-10 text-white">
        <h1 className="text-2xl font-bold">Skeltor - R3F Demo</h1>
        <p className="text-sm text-gray-400">React Three Fiber test scene</p>
      </div>
      <Canvas camera={{ position: [3, 3, 3], fov: 50 }}>
        <ambientLight intensity={0.5} />
        <directionalLight position={[5, 5, 5]} intensity={1} />
        <RotatingCube />
        <Grid args={[10, 10]} />
        <OrbitControls />
      </Canvas>
    </main>
  )
}
