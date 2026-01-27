'use client'

import { useState, useRef, useEffect, Suspense, useMemo, useCallback } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, Grid, Environment } from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import Skeleton from './Skeleton'
import TransformableBit from './TransformableBit'
import { useAvatarStore } from '@/lib/avatarStore'
import { WebGLErrorBoundary } from './WebGLErrorBoundary'
import MirrorDialog from '../ui/MirrorDialog'
import { Box3, Vector3, Sphere } from 'three'

// Helper component to handle focus action from within Canvas
function FocusHelper({ orbitControlsRef, selectedInstanceId, placedBits }: {
  orbitControlsRef: React.RefObject<OrbitControlsImpl | null>
  selectedInstanceId: string | null
  placedBits: any[]
}) {
  const { scene, camera } = useThree()
  
  useEffect(() => {
    const handleFocus = () => {
      if (!selectedInstanceId || !orbitControlsRef.current) {
        return
      }
      
      const selectedBit = placedBits.find(bit => bit.id === selectedInstanceId)
      if (!selectedBit) {
        return
      }
      
      const controls = orbitControlsRef.current
      
      let targetObject: any = null
      scene.traverse((child: any) => {
        if (child.userData?.instanceId === selectedInstanceId) {
          targetObject = child
        }
      })
      
      if (!targetObject) {
        return
      }
      
      // Calculate bounding box
      const box = new Box3().setFromObject(targetObject)
      const center = new Vector3()
      const size = new Vector3()
      box.getCenter(center)
      box.getSize(size)
      
      // Calculate sphere that contains the object
      const maxDim = Math.max(size.x, size.y, size.z)
      const fov = (camera as any).fov * (Math.PI / 180)
      
      // Calculate distance to fit 80% of canvas (1/0.8 = 1.25 for some padding)
      const distance = (maxDim / 2) / Math.tan(fov / 2) / 0.8
      
      // Get current camera direction
      const direction = new Vector3()
      camera.getWorldDirection(direction)
      
      // Position camera at calculated distance from center
      const newPosition = center.clone().sub(direction.multiplyScalar(distance))
      
      // Smoothly animate to new position
      controls.target.copy(center)
      camera.position.copy(newPosition)
      controls.update()
    }
    
    const handleFrameAll = () => {
      if (!orbitControlsRef.current || placedBits.length === 0) {
        return
      }
      
      const controls = orbitControlsRef.current
      
      // Find all objects with instanceId
      const allObjects: any[] = []
      scene.traverse((child: any) => {
        if (child.userData?.instanceId) {
          allObjects.push(child)
        }
      })
      
      if (allObjects.length === 0) {
        return
      }
      
      // Calculate combined bounding box
      const box = new Box3()
      allObjects.forEach(obj => {
        const objBox = new Box3().setFromObject(obj)
        box.union(objBox)
      })
      
      const center = new Vector3()
      const size = new Vector3()
      box.getCenter(center)
      box.getSize(size)
      
      // Calculate sphere that contains all objects
      const maxDim = Math.max(size.x, size.y, size.z)
      const fov = (camera as any).fov * (Math.PI / 180)
      
      // Calculate distance to fit 80% of canvas
      const distance = (maxDim / 2) / Math.tan(fov / 2) / 0.8
      
      // Get current camera direction
      const direction = new Vector3()
      camera.getWorldDirection(direction)
      
      // Position camera at calculated distance from center
      const newPosition = center.clone().sub(direction.multiplyScalar(distance))
      
      // Smoothly animate to new position
      controls.target.copy(center)
      camera.position.copy(newPosition)
      controls.update()
    }
    
    // Listen for custom focus events
    window.addEventListener('triggerFocus', handleFocus)
    window.addEventListener('triggerFrameAll', handleFrameAll)
    return () => {
      window.removeEventListener('triggerFocus', handleFocus)
      window.removeEventListener('triggerFrameAll', handleFrameAll)
    }
  }, [scene, camera, selectedInstanceId, placedBits, orbitControlsRef])
  
  return null
}

export default function Viewport() {
  const [showSkeleton, setShowSkeleton] = useState(true)
  const [showEnvironment, setShowEnvironment] = useState(true)
  const [isLoading, setIsLoading] = useState(false)
  const [contextLost, setContextLost] = useState(false)
  const [contextRestoreAttempts, setContextRestoreAttempts] = useState(0)
  const [showMirrorDialog, setShowMirrorDialog] = useState(false)
  const orbitControlsRef = useRef<OrbitControlsImpl>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const isInitializedRef = useRef(false)
  const canvasKeyRef = useRef('stable-canvas-key')
  
  const { placedBits, transformMode, setTransformMode, selectedInstanceId } = useAvatarStore()
  
  // Focus on selected object - triggers event for FocusHelper inside Canvas
  const focusOnSelected = useCallback(() => {
    window.dispatchEvent(new Event('triggerFocus'))
  }, [])
  
  // Frame all objects - triggers event for FocusHelper inside Canvas
  const frameAll = useCallback(() => {
    window.dispatchEvent(new Event('triggerFrameAll'))
  }, [])
  
  // Handle WebGL context recovery
  const handleContextLost = useCallback((event: Event) => {
    event.preventDefault()
    setContextLost(true)
    setIsLoading(true)
  }, [])

  const handleContextRestored = useCallback(() => {
    setContextLost(false)
    setIsLoading(false)
    setContextRestoreAttempts(prev => prev + 1)
  }, [])

  // Keyboard shortcuts for transform modes and focus
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Only respond if not typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return
      }
      
      // Transform mode shortcuts
      if (e.key.toLowerCase() === 'w') {
        setTransformMode('translate')
      } else if (e.key.toLowerCase() === 'e') {
        setTransformMode('rotate')
      } else if (e.key.toLowerCase() === 'r') {
        setTransformMode('scale')
      } else if (e.key.toLowerCase() === 'f') {
        focusOnSelected()
      } else if (e.key.toLowerCase() === 'a') {
        frameAll()
      }
      
      // Undo/Redo shortcuts
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0
      const isCtrlOrCmd = isMac ? e.metaKey : e.ctrlKey
      
      // Undo: Ctrl/Cmd+Z
      if (isCtrlOrCmd && !e.shiftKey && e.key.toLowerCase() === 'z') {
        console.log('[VIEWPORT] Undo shortcut triggered')
        e.preventDefault()
        useAvatarStore.getState().undo()
      }
      // Redo: Ctrl/Cmd+Y
      else if (isCtrlOrCmd && e.key.toLowerCase() === 'y') {
        console.log('[VIEWPORT] Redo shortcut triggered')
        e.preventDefault()
        useAvatarStore.getState().redo()
      }
      // Mirror: Ctrl/Cmd+M
      else if (isCtrlOrCmd && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        setShowMirrorDialog(true)
      }
    }
    
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [setTransformMode, focusOnSelected, frameAll])

  // Handle WebGL context events
  useEffect(() => {
    if (!canvasRef.current) return
    
    const canvas = canvasRef.current.querySelector('canvas')
    if (canvas) {
      canvas.addEventListener('webglcontextlost', handleContextLost as EventListener)
      canvas.addEventListener('webglcontextrestored', handleContextRestored as EventListener)
      
      return () => {
        canvas.removeEventListener('webglcontextlost', handleContextLost as EventListener)
        canvas.removeEventListener('webglcontextrestored', handleContextRestored as EventListener)
      }
    }
  }, [handleContextLost, handleContextRestored])

  // Handle initial canvas load
  useEffect(() => {
    return () => {
      // Cleanup on unmount
    }
  }, [])

  // Memoize Canvas props to prevent unnecessary re-renders
  const canvasProps = useMemo(() => ({
    camera: { position: [2, 3.0, 2] as [number, number, number], fov: 50 },
    gl: { 
      preserveDrawingBuffer: true, 
      antialias: true,
      powerPreference: 'high-performance' as const,
      failIfMajorPerformanceCaveat: false,
      alpha: false,
      stencil: false,
    },
    dpr: [1, 2] as [number, number],
    onCreated: () => {
      setIsLoading(false)
      isInitializedRef.current = true
    }
  }), [])
  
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
      
      {/* Transform Mode Controls */}
      <div className="absolute top-4 left-4 z-10 bg-gray-800 rounded-lg p-2 border border-gray-700">
        <div className="text-xs text-gray-400 mb-2 px-1">Transform Mode</div>
        <div className="flex gap-1">
          <button
            onClick={() => setTransformMode('translate')}
            className={`px-3 py-1.5 text-sm rounded ${
              transformMode === 'translate'
                ? 'bg-blue-600 text-white' 
                : 'bg-gray-700 text-gray-300'
            } hover:opacity-80 transition-opacity`}
            title="Move (W)"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
            </svg>
          </button>
          <button
            onClick={() => setTransformMode('rotate')}
            className={`px-3 py-1.5 text-sm rounded ${
              transformMode === 'rotate'
                ? 'bg-blue-600 text-white' 
                : 'bg-gray-700 text-gray-300'
            } hover:opacity-80 transition-opacity`}
            title="Rotate (E)"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
          <button
            onClick={() => setTransformMode('scale')}
            className={`px-3 py-1.5 text-sm rounded ${
              transformMode === 'scale'
                ? 'bg-blue-600 text-white' 
                : 'bg-gray-700 text-gray-300'
            } hover:opacity-80 transition-opacity`}
            title="Scale (R)"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
            </svg>
          </button>
        </div>
      </div>
      
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-950 z-20">
          <div className="text-center">
            <div className="animate-spin w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full mx-auto mb-4"></div>
            <p className="text-gray-400 text-sm">Loading 3D Viewport...</p>
          </div>
        </div>
      )}
      
      {contextLost && contextRestoreAttempts > 2 && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-950/95 z-30">
          <div className="text-center p-8 bg-gray-800 rounded-lg border border-gray-700">
            <svg className="w-16 h-16 text-yellow-500 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <h3 className="text-xl font-semibold text-white mb-2">Graphics Context Issue</h3>
            <p className="text-gray-400 mb-4">The 3D viewport needs to be reloaded</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors"
            >
              Reload Page
            </button>
          </div>
        </div>
      )}
      
      <div ref={canvasRef} className="w-full h-full">
        <Canvas key={canvasKeyRef.current} {...canvasProps}>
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
        
        {/* Render Placed Bits with Transform Controls */}
        {placedBits.map((instance) => (
          <Suspense key={instance.id} fallback={null}>
            <TransformableBit instance={instance} />
          </Suspense>
        ))}
        
        <Grid args={[10, 10]} />
        
        {/* Controls */}
        <OrbitControls ref={orbitControlsRef} makeDefault />
        
        {/* Focus Helper - handles camera focus from keyboard */}
        <FocusHelper 
          orbitControlsRef={orbitControlsRef as any}
          selectedInstanceId={selectedInstanceId}
          placedBits={placedBits}
        />
      </Canvas>
      </div>
      
      {/* Mirror Dialog */}
      <MirrorDialog 
        isOpen={showMirrorDialog} 
        onClose={() => setShowMirrorDialog(false)} 
      />
    </div>
  )
}
