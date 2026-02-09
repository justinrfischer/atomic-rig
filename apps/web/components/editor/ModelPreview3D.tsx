'use client'

import { Suspense, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, useGLTF, Environment, Center } from '@react-three/drei'
import { Loader2 } from 'lucide-react'

interface ModelPreview3DProps {
  modelUrl: string
  className?: string
}

function LoadedModel({ url }: { url: string }) {
  const { scene } = useGLTF(url)
  return (
    <Center>
      <primitive object={scene.clone()} />
    </Center>
  )
}

function ModelScene({ modelUrl }: { modelUrl: string }) {
  return (
    <>
      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 5, 5]} intensity={1} />
      <Suspense fallback={null}>
        <LoadedModel url={modelUrl} />
        <Environment preset="studio" />
      </Suspense>
      <OrbitControls
        makeDefault
        enablePan={false}
        minDistance={0.5}
        maxDistance={5}
        autoRotate
        autoRotateSpeed={2}
      />
    </>
  )
}

export default function ModelPreview3D({ modelUrl, className }: ModelPreview3DProps) {
  const [isLoading, setIsLoading] = useState(true)
  const containerRef = useRef<HTMLDivElement>(null)

  return (
    <div
      ref={containerRef}
      className={`relative rounded-lg overflow-hidden border border-gray-700 bg-gray-900 ${className || ''}`}
      style={{ aspectRatio: '1 / 1' }}
    >
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center z-10 bg-gray-900">
          <Loader2 className="w-6 h-6 text-gray-500 animate-spin" />
        </div>
      )}
      <Canvas
        camera={{ position: [0, 0, 2.5], fov: 45 }}
        onCreated={() => setIsLoading(false)}
        style={{ background: '#111827' }}
      >
        <ModelScene modelUrl={modelUrl} />
      </Canvas>
      <div className="absolute bottom-2 left-2 text-[10px] text-gray-600">
        Click & drag to rotate
      </div>
    </div>
  )
}
