'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useSearchParams } from 'next/navigation'
import Navbar from '@/components/editor/Navbar'
import BitLibrary from '@/components/editor/BitLibrary'
import PropertiesPanel from '@/components/editor/PropertiesPanel'
import Viewport from '@/components/three/Viewport'
import { AutoSaveRecoveryDialog } from '@/components/ui/AutoSaveRecoveryDialog'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useAutoSave } from '@/lib/hooks/useAutoSave'
import { useAvatarStore } from '@/lib/avatarStore'
import { loadFromLocalStorage, clearLocalStorage, hasRecentAutoSave } from '@/lib/autoSave'
import { hydrateStore } from '@/lib/avatarSerializer'
import { importAvatarJSON, validateImportedAvatar, isLikelyAvatarFile } from '@/lib/avatarImport'
import { loadAvatarFromCollection } from '@/lib/avatarCollection'

export default function Home() {
  const searchParams = useSearchParams()
  const isDirty = useAvatarStore((state) => state.isDirty)
  
  const [showRecoveryDialog, setShowRecoveryDialog] = useState(false)
  const [recoveryData, setRecoveryData] = useState<{
    avatarName: string
    timestamp: string
    bitCount: number
  } | null>(null)
  
  const [isDragging, setIsDragging] = useState(false)
  const [showDropConfirm, setShowDropConfirm] = useState(false)
  const [pendingDropFile, setPendingDropFile] = useState<File | null>(null)
  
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
  
  // Check for auto-save on mount
  useEffect(() => {
    // Skip auto-save recovery if loading from URL
    const avatarId = searchParams.get('avatarId')
    if (avatarId) return
    
    // Check if there's a recent auto-save
    if (hasRecentAutoSave(60)) {
      const autoSave = loadFromLocalStorage()
      if (autoSave) {
        setRecoveryData({
          avatarName: autoSave.avatar.name,
          timestamp: autoSave.timestamp,
          bitCount: autoSave.avatar.bits.length
        })
        setShowRecoveryDialog(true)
      }
    }
  }, [searchParams])
  
  const handleRecover = () => {
    const autoSave = loadFromLocalStorage()
    if (autoSave) {
      try {
        // Load auto-save into store
        hydrateStore(autoSave.avatar)
        setShowRecoveryDialog(false)
        // Keep auto-save in localStorage (will be overwritten on next save)
        console.log('Auto-save recovered successfully')
      } catch (error) {
        console.error('Failed to recover auto-save:', error)
        // TODO: Show error toast
        setShowRecoveryDialog(false)
      }
    }
  }
  
  const handleDiscard = () => {
    clearLocalStorage()
    setShowRecoveryDialog(false)
    console.log('Auto-save discarded')
  }
  
  const handleCancel = () => {
    setShowRecoveryDialog(false)
    // Leave auto-save in localStorage
  }
  
  /**
   * Navigation guard for unsaved changes
   */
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
    const file = files.find(f => f.name.endsWith('.json'))
    
    if (!file) {
      toast.error('No JSON file found')
      return
    }
    
    // Check for unsaved changes
    if (isDirty) {
      setPendingDropFile(file)
      setShowDropConfirm(true)
    } else {
      handleFileDrop(file)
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
  
  return (
    <>
      {/* Auto-Save Recovery Dialog */}
      {recoveryData && (
        <AutoSaveRecoveryDialog
          isOpen={showRecoveryDialog}
          avatarName={recoveryData.avatarName}
          timestamp={recoveryData.timestamp}
          bitCount={recoveryData.bitCount}
          onRecover={handleRecover}
          onDiscard={handleDiscard}
          onCancel={handleCancel}
        />
      )}
      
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
              <h3 className="text-xl font-semibold text-white mb-2">Drop Avatar JSON</h3>
              <p className="text-sm text-zinc-400">Release to load avatar</p>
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
