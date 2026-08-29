'use client'

import { useState, useRef, useEffect, Suspense, useMemo, useCallback } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, Grid, Stage, Environment } from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import Skeleton from './Skeleton'
import TransformableBit from './TransformableBit'
import { VertexCountTracker } from './VertexCountTracker'
import { useAvatarStore } from '@/lib/avatarStore'
import { WebGLErrorBoundary } from './WebGLErrorBoundary'
import MirrorDialog from '../ui/MirrorDialog'
import { Box3, Vector3, Sphere, Raycaster, Vector2 } from 'three'
import { deriveStudioColors } from '@/lib/studioPresets'
import { toast } from 'sonner'
import { blendToPlacementPose, blendBackFromPlacementPose } from '@/lib/animationManager'
import { captureChoreoState, applyCameraChoreography } from '@/lib/cameraChoreography'
import { SelectionRegistryProvider } from './selectionRegistry'
import { SelectionOutline } from './SelectionOutline'
import { StudioEnvironment } from './StudioEnvironment'
import SplatMesh from './SplatMesh'
import { clearSplatCache } from '@/lib/splatLoader'
import { assetUrl, hasAssetCdn } from '@/lib/assetUrl'

// Sets the WebGL clear color to match the light page background
function SceneClearColor({ color }: { color: string }) {
  const { gl } = useThree()
  useEffect(() => {
    gl.setClearColor(color, 1)
  }, [gl, color])
  return null
}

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

// Helper: raycast from mouse coordinates to find a Bone in the skeleton
function findBoneAtPosition(
  clientX: number, clientY: number,
  gl: { domElement: HTMLCanvasElement },
  camera: any,
  scene: any
): string | null {
  const rect = gl.domElement.getBoundingClientRect()
  const mouse = new Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  )
  const raycaster = new Raycaster()
  raycaster.setFromCamera(mouse, camera)
  const intersects = raycaster.intersectObjects(scene.children, true)
  
  // First pass: look for bone handle spheres tagged with userData
  for (const hit of intersects) {
    if (hit.object.userData?.isBoneHandle && hit.object.userData?.boneName) {
      return hit.object.userData.boneName
    }
  }
  
  // Fallback: walk parent chain looking for Bone objects
  for (const hit of intersects) {
    let obj = hit.object
    while (obj) {
      if (obj.type === 'Bone' || obj.constructor.name === 'Bone') {
        return obj.name
      }
      obj = obj.parent as any
    }
  }
  return null
}

// Helper component to handle drag-and-drop placement from BitLibrary onto the 3D viewport
function DragDropPlacement() {
  const { scene, camera, gl } = useThree()
  const { placeBit, setDragHoveredBone, stopDraggingBit } = useAvatarStore()
  const dragRafRef = useRef<number | null>(null)

  // Watch the composite "placement active" state: true when the user is either
  // dragging a bit OR has clicked to select one for placement.
  // Transition false→true: blend skeleton into T-Pose.
  // Transition true→false: blend back to the original animation where it left off.
  useEffect(() => {
    let wasActive = false
    // Refs to pending blend-back so we can cancel if placement re-activates
    let pendingTimer: ReturnType<typeof setTimeout> | null = null
    let pendingListener: (() => void) | null = null

    const cancelPending = () => {
      if (pendingTimer !== null) { clearTimeout(pendingTimer); pendingTimer = null }
      if (pendingListener !== null) {
        window.removeEventListener('bitRunPlacementComplete', pendingListener)
        pendingListener = null
      }
    }

    const scheduleBlendBack = () => {
      cancelPending()

      let fired = false
      const doBlendBack = () => {
        if (fired) return
        fired = true
        cancelPending()
        blendBackFromPlacementPose(0.35)
      }

      const onEvent = () => doBlendBack()
      pendingListener = onEvent
      // Wait for runPlacement to signal completion (or fall back after 1.5 s)
      window.addEventListener('bitRunPlacementComplete', onEvent, { once: true })
      pendingTimer = setTimeout(doBlendBack, 1500)
    }

    const unsub = useAvatarStore.subscribe((state) => {
      const isActive = state.isDraggingBit || state.selectedBitId !== null
      if (isActive && !wasActive) {
        cancelPending() // abort any pending blend-back if placement re-activates
        blendToPlacementPose(0.35)
      } else if (!isActive && wasActive) {
        scheduleBlendBack()
      }
      wasActive = isActive
    })
    return () => {
      unsub()
      cancelPending()
    }
  }, [])
  
  useEffect(() => {
    // Attach directly to the <canvas> element — the wrapper div doesn't
    // reliably receive drag events because the Canvas element sits on top.
    const canvas = gl.domElement
    if (!canvas) return
    
    const handleDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('application/atomicrig-bit')) return
      e.preventDefault()
    }
    
    const handleDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('application/atomicrig-bit')) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'

      // Throttle raycasting to one per animation frame — dragover fires every few ms
      if (dragRafRef.current !== null) return
      const clientX = e.clientX
      const clientY = e.clientY
      dragRafRef.current = requestAnimationFrame(() => {
        dragRafRef.current = null
        const boneName = findBoneAtPosition(clientX, clientY, gl, camera, scene)
        setDragHoveredBone(boneName)
      })
    }

    const handleDragLeave = (e: DragEvent) => {
      // Only act when truly leaving the canvas
      const related = e.relatedTarget as Node | null
      if (related && canvas.contains(related)) return
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current)
        dragRafRef.current = null
      }
      setDragHoveredBone(null)
    }
    
    const handleDrop = (e: DragEvent) => {
      e.preventDefault()
      const bitId = e.dataTransfer?.getData('application/atomicrig-bit')

      if (!bitId) return

      // Cancel any pending rAF from dragover before reading final position
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current)
        dragRafRef.current = null
      }

      const boneName = findBoneAtPosition(e.clientX, e.clientY, gl, camera, scene)

      setDragHoveredBone(null)
      stopDraggingBit()
      
      if (boneName) {
        placeBit(bitId, boneName)
        toast.success(`Bit placed on ${boneName}`, { duration: 2000 })
      } else {
        toast.info('Drop on a joint to place the bit', { duration: 2000 })
      }
    }
    
    canvas.addEventListener('dragenter', handleDragEnter)
    canvas.addEventListener('dragover', handleDragOver)
    canvas.addEventListener('dragleave', handleDragLeave)
    canvas.addEventListener('drop', handleDrop)
    
    return () => {
      canvas.removeEventListener('dragenter', handleDragEnter)
      canvas.removeEventListener('dragover', handleDragOver)
      canvas.removeEventListener('dragleave', handleDragLeave)
      canvas.removeEventListener('drop', handleDrop)
    }
  }, [scene, camera, gl, placeBit, setDragHoveredBone, stopDraggingBit])
  
  return null
}

// ---------------------------------------------------------------------------
// CaptureChoreographer — runs the cinematic camera orbit when sharing
// ---------------------------------------------------------------------------
function CaptureChoreographer({
  orbitControlsRef,
}: {
  orbitControlsRef: React.RefObject<OrbitControlsImpl | null>
}) {
  useEffect(() => {
    const handleStart = (e: Event) => {
      const { durationMs } = (e as CustomEvent).detail as { durationMs: number }
      const controls = orbitControlsRef.current
      if (!controls) return

      const savedEnabled = controls.enabled
      controls.enabled = false

      const state = captureChoreoState(controls)
      const startTime = performance.now()
      let rafId: number

      const animate = () => {
        const elapsed = performance.now() - startTime
        const progress = Math.min(elapsed / durationMs, 1)
        applyCameraChoreography(progress, state, controls)

        if (progress < 1) {
          rafId = requestAnimationFrame(animate)
        } else {
          controls.enabled = savedEnabled
          window.dispatchEvent(new CustomEvent('cameraChoreoComplete'))
        }
      }
      rafId = requestAnimationFrame(animate)

      // Allow cancellation (e.g. modal closed mid-capture)
      const handleCancel = () => {
        cancelAnimationFrame(rafId)
        controls.enabled = savedEnabled
        // Restore original camera position
        const { avatarCenter, initialDistance, initialAzimuth, initialElevation } = state
        const x = avatarCenter.x + initialDistance * Math.cos(initialElevation) * Math.sin(initialAzimuth)
        const y = avatarCenter.y + initialDistance * Math.sin(initialElevation)
        const z = avatarCenter.z + initialDistance * Math.cos(initialElevation) * Math.cos(initialAzimuth)
        ;(controls.object as any).position.set(x, y, z)
        controls.target.copy(avatarCenter)
        controls.update()
      }
      window.addEventListener('cancelCameraChoreography', handleCancel, { once: true })
    }

    window.addEventListener('startCameraChoreography', handleStart)
    return () => window.removeEventListener('startCameraChoreography', handleStart)
  }, [orbitControlsRef])

  return null
}

// Helper component to clear selection when clicking on empty space
function ClearSelectionOnEmpty() {
  const { scene, camera } = useThree()
  const selectInstance = useAvatarStore((state) => state.selectInstance)
  const setSelectedInstanceIds = useAvatarStore((state) => state.setSelectedInstanceIds)
  
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      // Only handle left clicks without modifier keys
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return
      
      // Calculate mouse position in normalized device coordinates
      const canvas = event.target as HTMLCanvasElement
      if (!canvas) return
      
      const rect = canvas.getBoundingClientRect()
      const x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      const y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      
      // Raycast to see if we hit any objects
      const raycaster = new Raycaster()
      raycaster.setFromCamera(new Vector2(x, y), camera)
      const intersects = raycaster.intersectObjects(scene.children, true)
      
      // If we didn't hit anything with userData.instanceId, clear selection
      const hitBit = intersects.some(hit => {
        let obj = hit.object
        while (obj) {
          if (obj.userData?.instanceId) return true
          obj = obj.parent as any
        }
        return false
      })
      
      if (!hitBit) {
        selectInstance(null)
        setSelectedInstanceIds(new Set())
      }
    }
    
    const canvas = document.querySelector('canvas')
    if (canvas) {
      canvas.addEventListener('click', handleClick)
      return () => canvas.removeEventListener('click', handleClick)
    }
  }, [scene, camera, selectInstance, setSelectedInstanceIds])
  
  return null
}

export default function Viewport() {
  // Get viewport settings from global store
  const {
    placedBits,
    transformMode,
    setTransformMode,
    selectedInstanceId,
    showSkeletonHelpers,
    showEnvironment,
    showJointHandles,
    showGrid,
    studioBaseColor,
    splatPosition,
    splatRotation,
    splatScale,
    splatVisible,
  } = useAvatarStore()
  
  const [isLoading, setIsLoading] = useState(false)
  const [contextLost, setContextLost] = useState(false)
  const [contextRestoreAttempts, setContextRestoreAttempts] = useState(0)
  const [showMirrorDialog, setShowMirrorDialog] = useState(false)
  const orbitControlsRef = useRef<OrbitControlsImpl>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const isInitializedRef = useRef(false)
  const canvasKeyRef = useRef('stable-canvas-key')

  // Clear splat cache on unmount to prevent rendering issues when navigating
  useEffect(() => {
    return () => {
      clearSplatCache()
    }
  }, [])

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
        e.preventDefault()
        useAvatarStore.getState().undo()
      }
      // Redo: Ctrl/Cmd+Y
      else if (isCtrlOrCmd && e.key.toLowerCase() === 'y') {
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
    camera: { position: [-0.038, 2.0, 3.763] as [number, number, number], fov: 50 },
    shadows: true,
    gl: {
      preserveDrawingBuffer: true,
      antialias: true,
      powerPreference: 'high-performance' as const,
      failIfMajorPerformanceCaveat: false,
      alpha: false,
    },
    dpr: [1, 2] as [number, number],
    onCreated: () => {
      setIsLoading(false)
      isInitializedRef.current = true
    }
  }), [])
  
  return (
    <SelectionRegistryProvider>
    <div className="w-full h-full bg-[#f8faff] relative" data-tour="viewport">
      {/* Viewport Controls — Transform Mode */}
      <div className="absolute top-24 left-4 z-10 bg-white/80 backdrop-blur-xl rounded-2xl p-2 border border-blue-100/60 shadow-lg">
        <div className="text-xs text-slate-500 mb-2 px-1">Transform Mode</div>
        <div className="flex gap-1">
          <button
            onClick={() => setTransformMode('translate')}
            className={`px-3 py-1.5 text-sm rounded ${
              transformMode === 'translate'
                ? 'bg-blue-500 text-white' 
                : 'bg-white/60 text-slate-600 border border-blue-100'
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
                ? 'bg-blue-500 text-white' 
                : 'bg-white/60 text-slate-600 border border-blue-100'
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
                ? 'bg-blue-500 text-white' 
                : 'bg-white/60 text-slate-600 border border-blue-100'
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
        <div className="absolute inset-0 flex items-center justify-center bg-[#f8faff] z-20">
          <div className="text-center">
            <div className="animate-spin w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full mx-auto mb-4"></div>
            <p className="text-slate-400 text-sm">Loading 3D Viewport...</p>
          </div>
        </div>
      )}
      
      {contextLost && contextRestoreAttempts > 2 && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#f8faff]/95 z-30">
          <div className="text-center p-8 glass-panel rounded-[2rem] border border-blue-100">
            <svg className="w-16 h-16 text-amber-500 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <h3 className="text-xl font-semibold text-slate-800 mb-2">Graphics Context Issue</h3>
            <p className="text-slate-500 mb-4">The 3D viewport needs to be reloaded</p>
            <button
              onClick={() => window.location.reload()}
              className="blue-glow-btn px-4 py-2 rounded-full"
            >
              Reload Page
            </button>
          </div>
        </div>
      )}
      
      {/* Touch transform mode strip — shown on small screens below the viewport controls */}
      <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-10 flex gap-2 md:hidden">
        <button
          onTouchStart={(e) => { e.preventDefault(); setTransformMode('translate') }}
          className={`w-12 h-12 rounded-2xl flex items-center justify-center text-sm shadow-lg border transition-colors ${
            transformMode === 'translate'
              ? 'bg-blue-500 text-white border-blue-400'
              : 'bg-white/80 text-slate-600 border-blue-100'
          }`}
          title="Move (W)"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
          </svg>
        </button>
        <button
          onTouchStart={(e) => { e.preventDefault(); setTransformMode('rotate') }}
          className={`w-12 h-12 rounded-2xl flex items-center justify-center text-sm shadow-lg border transition-colors ${
            transformMode === 'rotate'
              ? 'bg-blue-500 text-white border-blue-400'
              : 'bg-white/80 text-slate-600 border-blue-100'
          }`}
          title="Rotate (E)"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        </button>
        <button
          onTouchStart={(e) => { e.preventDefault(); setTransformMode('scale') }}
          className={`w-12 h-12 rounded-2xl flex items-center justify-center text-sm shadow-lg border transition-colors ${
            transformMode === 'scale'
              ? 'bg-blue-500 text-white border-blue-400'
              : 'bg-white/80 text-slate-600 border-blue-100'
          }`}
          title="Scale (R)"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
          </svg>
        </button>
      </div>

      <div ref={canvasRef} className="w-full h-full" style={{ touchAction: 'none' }}>
        <Canvas key={canvasKeyRef.current} {...canvasProps}>
          <SelectionOutline />
          <SceneClearColor color={deriveStudioColors(studioBaseColor).backgroundColor} />
        {/* Lighting */}
        <ambientLight intensity={0.5} />
        <directionalLight position={[5, 5, 5]} intensity={0.8} castShadow shadow-mapSize={[1024, 1024]} />
        <directionalLight position={[-5, 3, -5]} intensity={0.3} />

        {/* HDRI for reflections on bits */}
        {showEnvironment && <Environment preset="city" background={false} />}

        {/* Visual infinity cove backdrop */}
        {/* Gaussian splat environment when an asset CDN is configured, otherwise the
            procedural studio — so a fresh clone with no configuration still renders a
            scene. Note the splat pops in when it finishes streaming; the environment is
            briefly empty during load, because useSplatLoader resolves via state rather
            than by suspending. */}
        {showEnvironment && (
          hasAssetCdn() && splatVisible ? (
            <SplatMesh
              url={assetUrl('/models/environment/robo_room_scene.ply')}
              position={splatPosition}
              rotation={splatRotation}
              scale={splatScale}
            />
          ) : (
            <StudioEnvironment baseColor={studioBaseColor} />
          )
        )}

        {/* 3D Content */}
        <Skeleton
          showHelpers={showSkeletonHelpers}
          enablePlacement={true}
          showJointHandles={showJointHandles}
        />

        {placedBits.map((instance) => (
          <WebGLErrorBoundary key={instance.id} fallback={null}>
            <Suspense fallback={null}>
              <TransformableBit instance={instance} />
            </Suspense>
          </WebGLErrorBoundary>
        ))}
        
        {showGrid && (
          <Grid
            args={[100, 100]}
            cellSize={1}
            cellThickness={0.8}
            cellColor="#93c5fd"
            sectionSize={5}
            sectionThickness={1.5}
            sectionColor="#60a5fa"
            fadeDistance={40}
            fadeStrength={1}
            infiniteGrid
          />
        )}
        
        {/* Controls — one-finger: rotate, two-finger: dolly+pan */}
        <OrbitControls
          ref={orbitControlsRef}
          makeDefault
          enablePan={true}
          enableZoom={true}
          enableRotate={true}
        />
        
        {/* Drag-drop from BitLibrary onto viewport */}
        <DragDropPlacement />
        
        {/* Clear selection on empty space click */}
        <ClearSelectionOnEmpty />
        
        {/* Focus Helper - handles camera focus from keyboard */}
        <FocusHelper 
          orbitControlsRef={orbitControlsRef as any}
          selectedInstanceId={selectedInstanceId}
          placedBits={placedBits}
        />

        {/* Cinematic camera orbit for avatar sharing */}
        <CaptureChoreographer orbitControlsRef={orbitControlsRef} />

        {/* Tracks total vertex count for Statistics panel */}
        <VertexCountTracker />
      </Canvas>
      </div>
      
      {/* Mirror Dialog */}
      <MirrorDialog 
        isOpen={showMirrorDialog} 
        onClose={() => setShowMirrorDialog(false)} 
      />
    </div>
    </SelectionRegistryProvider>
  )
}
