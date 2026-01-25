'use client'

import { Suspense, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useSearchParams } from 'next/navigation'
import { useUser } from '@clerk/nextjs'
import Navbar from '@/components/editor/Navbar'
import BitLibrary from '@/components/editor/BitLibrary'
import PropertiesPanel from '@/components/editor/PropertiesPanel'
import Viewport from '@/components/three/Viewport'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import BitUploadModal from '@/components/editor/BitUploadModal'
import { useAutoSave } from '@/lib/hooks/useAutoSave'
import { useAvatarStore } from '@/lib/avatarStore'
import { hydrateStore } from '@/lib/avatarSerializer'
import { importAvatarJSON, validateImportedAvatar, isLikelyAvatarFile } from '@/lib/avatarImport'
import { loadAvatarFromCollection } from '@/lib/avatarCollection'

function EditorContent() {
  const searchParams = useSearchParams()
  const { isSignedIn } = useUser()
  const isDirty = useAvatarStore((state) => state.isDirty)
  
  const [isDragging, setIsDragging] = useState(false)
  const [showDropConfirm, setShowDropConfirm] = useState(false)
  const [pendingDropFile, setPendingDropFile] = useState<File | null>(null)
  const [showBitUploadModal, setShowBitUploadModal] = useState(false)
  const [pendingBitFile, setPendingBitFile] = useState<File | null>(null)
  
  // Expose test helpers
  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as any).__TEST_PLACE_BIT__ = (bitId: string, jointId: string) => {
        useAvatarStore.getState().placeBit(bitId, jointId)
      }
      ;(window as any).__AVATAR_STORE__ = useAvatarStore
    }
    return () => {
      if (typeof window !== 'undefined') {
        delete (window as any).__TEST_PLACE_BIT__
        delete (window as any).__AVATAR_STORE__
      }
    }
  }, [])
  
  // Set up auto-save with 60-second interval
  const { isSaving, lastSaveTime, storageUsage } = useAutoSave({
    intervalMs: 60000,
    enabled: true,
    onSave: () => {
      console.log('Auto-save successful')
    },
    onError: (error) => {
      console.error('Auto-save error:', error)
      // TODO: Show toast notification on error
    }
  })
  
  // Load avatar from URL query param
  useEffect(() => {
    const avatarId = searchParams.get('avatarId')
    if (avatarId) {
      try {
        const avatar = loadAvatarFromCollection(avatarId)
        if (avatar) {
          const result = hydrateStore(avatar)
          if (result.success) {
            toast.success('Avatar loaded', {
              description: avatar.name
            })
          }
          // Clear URL param
          window.history.replaceState({}, '', '/')
        } else {
          toast.error('Avatar not found', {
            description: 'The requested avatar could not be loaded'
          })
        }
      } catch (error) {
        console.error('Failed to load avatar:', error)
        toast.error('Failed to load avatar', {
          description: error instanceof Error ? error.message : 'Unknown error'
        })
      }
    }
  }, [searchParams])

  // Warn before unload if there are unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault()
        // Chrome requires returnValue to be set
        e.returnValue = ''
      }
    }
    
    window.addEventListener('beforeunload', handleBeforeUnload)
    
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [isDirty])
  
  /**
   * Handle file drop
   */
  const handleFileDrop = async (file: File) => {
    try {
      // Check if it's likely an avatar file
      const isAvatar = await isLikelyAvatarFile(file)
      if (!isAvatar) {
        toast.error('Invalid file', {
          description: 'This does not appear to be a valid avatar JSON file'
        })
        return
      }
      
      // Import and validate
      const avatar = await importAvatarJSON(file)
      const validation = validateImportedAvatar(avatar)
      
      if (!validation.valid) {
        toast.error('Import failed', {
          description: validation.errors.join('; ')
        })
        return
      }
      
      // Show warnings if any
      if (validation.warnings.length > 0) {
        toast.warning('Import completed with warnings', {
          description: `${validation.warnings.length} warning(s)`
        })
      }
      
      // Load into store
      const result = hydrateStore(avatar)
      
      if (result.success) {
        toast.success('Avatar loaded successfully', {
          description: `${avatar.name} (${avatar.bits.length} bits)`
        })
      }
    } catch (error) {
      console.error('Drop import error:', error)
      toast.error('Import failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      })
    }
  }
  
  /**
   * Drag and drop handlers
   */
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }
  
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    // Only set dragging to false if leaving the window
    if (e.currentTarget === e.target) {
      setIsDragging(false)
    }
  }
  
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }
  
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    
    const files = Array.from(e.dataTransfer.files)
    
    // Check if it's a .glb file (bit upload)
    const glbFile = files.find(f => f.name.toLowerCase().endsWith('.glb'))
    if (glbFile) {
      if (!isSignedIn) {
        toast.error('Sign in required', {
          description: 'Please sign in to upload custom bits'
        })
        return
      }
      setPendingBitFile(glbFile)
      setShowBitUploadModal(true)
      return
    }
    
    // Check if it's a .json file (avatar import)
    const jsonFile = files.find(f => f.name.toLowerCase().endsWith('.json'))
    if (!jsonFile) {
      toast.error('Invalid file', {
        description: 'Drop a .glb file to upload a bit or a .json file to load an avatar'
      })
      return
    }
    
    // Check for unsaved changes before loading avatar
    if (isDirty) {
      setPendingDropFile(jsonFile)
      setShowDropConfirm(true)
    } else {
      handleFileDrop(jsonFile)
    }
  }
  
  const handleConfirmDrop = () => {
    setShowDropConfirm(false)
    if (pendingDropFile) {
      handleFileDrop(pendingDropFile)
      setPendingDropFile(null)
    }
  }
  
  const handleCancelDrop = () => {
    setShowDropConfirm(false)
    setPendingDropFile(null)
  }
  
  const handleBitUploadSuccess = () => {
    // BitLibrary will refresh itself
    setPendingBitFile(null)
  }
  
  return (
    <>
      {/* Drop Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showDropConfirm}
        title="Unsaved Changes"
        message="You have unsaved changes. Loading a new avatar will discard them. Continue?"
        confirmText="Discard & Load"
        cancelText="Cancel"
        confirmVariant="danger"
        onConfirm={handleConfirmDrop}
        onCancel={handleCancelDrop}
      />
      
      {/* Bit Upload Modal */}
      <BitUploadModal
        open={showBitUploadModal}
        onClose={() => {
          setShowBitUploadModal(false)
          setPendingBitFile(null)
        }}
        onSuccess={handleBitUploadSuccess}
        preloadedFile={pendingBitFile}
      />
      <div 
        className="w-screen h-screen flex flex-col bg-gray-950 relative"
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        {/* Drag Overlay */}
        {isDragging && (
          <div className="absolute inset-0 z-40 bg-blue-500/10 backdrop-blur-sm border-4 border-dashed border-blue-500 flex items-center justify-center">
            <div className="bg-zinc-900 border border-blue-500 rounded-lg p-8 text-center">
              <svg className="w-16 h-16 text-blue-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              <h3 className="text-xl font-semibold text-white mb-2">Drop File Here</h3>
              <p className="text-sm text-zinc-400">.glb to upload bit • .json to load avatar</p>
            </div>
          </div>
        )}
        
        {/* Top Navigation */}
        <Navbar 
          isSaving={isSaving}
          lastSaveTime={lastSaveTime}
          storageUsage={storageUsage}
        />
        
        {/* Main Editor Area */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Sidebar - Bit Library */}
          <BitLibrary />
          
          {/* Center - 3D Viewport */}
          <Viewport />
          
          {/* Right Sidebar - Properties */}
          <PropertiesPanel />
        </div>
      </div>
    </>
  )
}

export default function Home() {
  return (
    <Suspense fallback={
      <div className="h-screen w-screen flex items-center justify-center bg-black">
        <div className="text-white text-lg">Loading editor...</div>
      </div>
    }>
      <EditorContent />
    </Suspense>
  )
}
