'use client'

import { useRef, useEffect, useMemo, Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, TransformControls, useGLTF, Environment } from '@react-three/drei'
import * as THREE from 'three'
import type { TransformControls as TransformControlsImpl } from 'three-stdlib'
import type { MaterialChannels } from '@/lib/materialTypes'

interface BitRotationPreviewProps {
  modelUrl: string
  euler: [number, number, number]       // radians, controlled by parent
  onEulerChange: (e: [number, number, number]) => void
  disabled?: boolean
  material?: MaterialChannels           // live material preview
}

export default function BitRotationPreview({ modelUrl, euler, onEulerChange, disabled = false, material }: BitRotationPreviewProps) {
  const DEG = 180 / Math.PI

  return (
    <div className="space-y-3">
      <div className="relative rounded-2xl overflow-hidden bg-slate-900" style={{ height: 320 }}>
        <Canvas
          camera={{ position: [0, 0, 2], fov: 45 }}
          gl={{ preserveDrawingBuffer: true }}
        >
          <ambientLight intensity={0.3} />
          <directionalLight position={[5, 5, 5]} intensity={0.8} />
          <directionalLight position={[-3, 2, -3]} intensity={0.3} />
          <Environment preset="studio" />
          <Suspense fallback={null}>
            <RotatableModel
              modelUrl={modelUrl}
              euler={euler}
              onEulerChange={onEulerChange}
              disabled={disabled}
              material={material}
            />
          </Suspense>
          <OrbitControls makeDefault enablePan={false} mouseButtons={{ LEFT: 2, MIDDLE: 1, RIGHT: 2 } as any} />
        </Canvas>
        {disabled && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="text-xs text-slate-400 bg-slate-900/70 px-2 py-1 rounded">View only</span>
          </div>
        )}
      </div>

      {/* Euler degree inputs */}
      <div className="grid grid-cols-3 gap-2">
        {(['X', 'Y', 'Z'] as const).map((axis, i) => (
          <label key={axis} className="flex flex-col gap-1">
            <span className="text-xs text-slate-500 font-medium">{axis}</span>
            <input
              type="number"
              disabled={disabled}
              value={Math.round(euler[i] * DEG * 10) / 10}
              onChange={(e) => {
                const deg = parseFloat(e.target.value) || 0
                const next = [...euler] as [number, number, number]
                next[i] = deg / DEG
                onEulerChange(next)
              }}
              className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-400 disabled:opacity-50 disabled:cursor-not-allowed"
              step={5}
            />
          </label>
        ))}
      </div>
    </div>
  )
}

// Inner component inside Canvas context.
// Uses group.rotation for visual display — TransformControls fires 'objectChange'
// while dragging; we read group.rotation and forward to parent each frame.
// isDragging ref prevents Euler inputs from fighting TransformControls mid-drag.
function RotatableModel({
  modelUrl,
  euler,
  onEulerChange,
  disabled,
  material,
}: {
  modelUrl: string
  euler: [number, number, number]
  onEulerChange: (e: [number, number, number]) => void
  disabled: boolean
  material?: MaterialChannels
}) {
  const { scene: rawScene } = useGLTF(modelUrl)
  const groupRef = useRef<THREE.Group>(null)
  const transformRef = useRef<TransformControlsImpl>(null)
  const isDragging = useRef(false)

  // Stable clone — recreated only when the model URL changes
  const cloned = useMemo(() => rawScene.clone(true), [rawScene])

  // Sync euler prop → group.rotation when inputs change (not during drag)
  useEffect(() => {
    if (!groupRef.current || isDragging.current) return
    groupRef.current.rotation.set(euler[0], euler[1], euler[2])
  }, [euler])

  // Apply live material preview to the cloned scene
  useEffect(() => {
    if (!material) return
    cloned.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (!mesh.isMesh || !mesh.material) return
      const m = mesh.material as THREE.MeshStandardMaterial
      if (material.albedo?.color) m.color.setRGB(material.albedo.color[0], material.albedo.color[1], material.albedo.color[2])
      if (material.roughness?.value !== undefined) m.roughness = material.roughness.value
      if (material.metalness?.value !== undefined) m.metalness = material.metalness.value
      if (material.emission) {
        m.emissive.setRGB(material.emission.color[0], material.emission.color[1], material.emission.color[2])
        m.emissiveIntensity = material.emission.intensity
      }
      if (material.clearcoat !== undefined) {
        m.clearcoat = material.clearcoat.value
        m.clearcoatRoughness = material.clearcoat.roughness
      }
      m.needsUpdate = true
    })
  }, [material, cloned])

  // Sync group.rotation → parent while TransformControls is being dragged
  useEffect(() => {
    const controls = transformRef.current
    if (!controls || disabled) return

    const handleObjectChange = () => {
      if (!groupRef.current) return
      const r = groupRef.current.rotation
      onEulerChange([r.x, r.y, r.z])
    }
    const handleDraggingChanged = (ev: { value: boolean }) => {
      isDragging.current = ev.value
    }

    // @ts-expect-error — TransformControls fires these events but they're not in Object3DEventMap
    controls.addEventListener('objectChange', handleObjectChange)
    // @ts-expect-error
    controls.addEventListener('dragging-changed', handleDraggingChanged)
    return () => {
      // @ts-expect-error
      controls.removeEventListener('objectChange', handleObjectChange)
      // @ts-expect-error
      controls.removeEventListener('dragging-changed', handleDraggingChanged)
    }
  }, [onEulerChange, disabled])

  return (
    <>
      <group ref={groupRef}>
        <primitive object={cloned} />
      </group>
      {!disabled && (
        <TransformControls
          ref={transformRef}
          object={groupRef as React.RefObject<THREE.Group>}
          mode="rotate"
          showX
          showY
          showZ
          size={1.1}
        />
      )}
    </>
  )
}
