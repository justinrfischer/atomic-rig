'use client'

import { useEffect, useState } from 'react'
import Navbar from '@/components/editor/Navbar'
import BitLibrary from '@/components/editor/BitLibrary'
import PropertiesPanel from '@/components/editor/PropertiesPanel'
import Viewport from '@/components/three/Viewport'
import { AutoSaveRecoveryDialog } from '@/components/ui/AutoSaveRecoveryDialog'
import { useAutoSave } from '@/lib/hooks/useAutoSave'
import { loadFromLocalStorage, clearLocalStorage, hasRecentAutoSave } from '@/lib/autoSave'
import { hydrateStore } from '@/lib/avatarSerializer'

export default function Home() {
  const [showRecoveryDialog, setShowRecoveryDialog] = useState(false)
  const [recoveryData, setRecoveryData] = useState<{
    avatarName: string
    timestamp: string
    bitCount: number
  } | null>(null)
  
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
  
  // Check for auto-save on mount
  useEffect(() => {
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
  }, [])
  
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
      
      <div className="w-screen h-screen flex flex-col bg-gray-950">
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
