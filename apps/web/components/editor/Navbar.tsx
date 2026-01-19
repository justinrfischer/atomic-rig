'use client'

import { useEffect, useState, useRef } from 'react'
import { toast } from 'sonner'
import { useAvatarStore } from '@/lib/avatarStore'
import { AutoSaveIndicator } from '@/components/ui/AutoSaveIndicator'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { exportAvatarJSON } from '@/lib/avatarExport'
import { serializeAvatar } from '@/lib/avatarSerializer'
import { importAvatarJSON, validateImportedAvatar } from '@/lib/avatarImport'
import { hydrateStore } from '@/lib/avatarSerializer'

interface NavbarProps {
  isSaving?: boolean
  lastSaveTime?: Date | null
  storageUsage?: number
}

export default function Navbar({ isSaving = false, lastSaveTime = null, storageUsage = 0 }: NavbarProps) {
  const avatarName = useAvatarStore((state) => state.avatarName)
  const isDirty = useAvatarStore((state) => state.isDirty)
  const avatarId = useAvatarStore((state) => state.avatarId)
  const placedBits = useAvatarStore((state) => state.placedBits)
  const avatarMetadata = useAvatarStore((state) => state.avatarMetadata)
  const createdDate = useAvatarStore((state) => state.createdDate)
  
  const [isExporting, setIsExporting] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  
  const fileInputRef = useRef<HTMLInputElement>(null)
  
  /**
   * Handle export avatar to JSON file
   */
  const handleExport = () => {
    if (isExporting) return
    
    setIsExporting(true)
    
    try {
      // Serialize current avatar
      const avatar = serializeAvatar(
        avatarId,
        avatarName,
        placedBits,
        avatarMetadata,
        createdDate
      )
      
      // Export to file
      const result = exportAvatarJSON(avatar)
      
      if (result.success) {
        toast.success('Avatar exported successfully', {
          description: `${avatarName}.json downloaded`
        })
      } else {
        toast.error('Export failed', {
          description: result.error || 'Unknown error'
        })
      }
    } catch (error) {
      console.error('Export error:', error)
      toast.error('Export failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      setIsExporting(false)
    }
  }
  
  /**
   * Handle import avatar from JSON file
   */
  const handleImport = async (file: File) => {
    setIsImporting(true)
    
    try {
      // Import and deserialize
      const avatar = await importAvatarJSON(file)
      
      // Validate against current catalog/skeleton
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
          description: `${validation.warnings.length} warning(s). Check console for details.`
        })
        console.warn('Import warnings:', validation.warnings)
      }
      
      // Load into store
      const result = hydrateStore(avatar)
      
      if (result.success) {
        toast.success('Avatar loaded successfully', {
          description: `${avatar.name} (${avatar.bits.length} bits)`
        })
      }
      
    } catch (error) {
      console.error('Import error:', error)
      toast.error('Import failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      setIsImporting(false)
      setPendingFile(null)
    }
  }
  
  /**
   * Handle file input change
   */
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    
    // Check for unsaved changes
    if (isDirty) {
      setPendingFile(file)
      setShowUnsavedDialog(true)
    } else {
      handleImport(file)
    }
    
    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }
  
  /**
   * Handle import button click
   */
  const handleImportClick = () => {
    fileInputRef.current?.click()
  }
  
  /**
   * Confirm discard and proceed with import
   */
  const handleConfirmImport = () => {
    setShowUnsavedDialog(false)
    if (pendingFile) {
      handleImport(pendingFile)
    }
  }
  
  /**
   * Cancel import
   */
  const handleCancelImport = () => {
    setShowUnsavedDialog(false)
    setPendingFile(null)
  }
  
  /**
   * Keyboard shortcut handler (Ctrl/Cmd+S)
   */
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Check for Ctrl+S (Windows/Linux) or Cmd+S (Mac)
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault() // Prevent browser's default save dialog
        handleExport()
      }
    }
    
    window.addEventListener('keydown', handleKeyDown)
    
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarId, avatarName, placedBits, avatarMetadata, createdDate, isExporting])
  
  return (
    <>
      {/* Unsaved Changes Dialog */}
      <ConfirmDialog
        isOpen={showUnsavedDialog}
        title="Unsaved Changes"
        message="You have unsaved changes. Loading a new avatar will discard them. Continue?"
        confirmText="Discard & Load"
        cancelText="Cancel"
        confirmVariant="danger"
        onConfirm={handleConfirmImport}
        onCancel={handleCancelImport}
      />
      
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        onChange={handleFileSelect}
        className="hidden"
      />
      
      <nav className="h-14 bg-gray-950 border-b border-gray-800 flex items-center px-4">
      <div className="flex items-center gap-6">
        <h1 className="text-xl font-bold text-white">RoboMill</h1>
        
        <div className="flex items-center gap-4 text-sm">
          {/* File Menu */}
          <button className="text-gray-400 hover:text-white transition-colors">
            File
          </button>
          <button className="text-gray-400 hover:text-white transition-colors">
            Edit
          </button>
          <button className="text-gray-400 hover:text-white transition-colors">
            View
          </button>
          <button className="text-gray-400 hover:text-white transition-colors">
            Help
          </button>
        </div>
      </div>
      
      <div className="ml-auto flex items-center gap-4">
        {/* Avatar Name */}
        <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-800 rounded border border-gray-700">
          <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          <span className="text-sm font-medium text-gray-200">
            {avatarName}
          </span>
          {isDirty && (
            <span className="text-orange-400 text-xs" title="Unsaved changes">
              •
            </span>
          )}
        </div>
        
        {/* Auto-Save Status */}
        <AutoSaveIndicator
          isSaving={isSaving}
          lastSaveTime={lastSaveTime}
          storageUsage={storageUsage}
        />
        
        {/* Action Buttons */}
        <button className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded transition-colors">
          Save
        </button>
        <button 
          onClick={handleImportClick}
          disabled={isImporting}
          className="px-3 py-1 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm rounded transition-colors flex items-center gap-1.5"
          title="Import avatar from JSON file"
        >
          {isImporting ? (
            <>
              <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/>
              </svg>
              <span>Loading...</span>
            </>
          ) : (
            <>
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
              <span>Import</span>
            </>
          )}
        </button>
        <button 
          onClick={handleExport}
          disabled={isExporting}
          className="px-3 py-1 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm rounded transition-colors flex items-center gap-1.5"
          title="Export avatar (Ctrl/Cmd+S)"
        >
          {isExporting ? (
            <>
              <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/>
              </svg>
              <span>Exporting...</span>
            </>
          ) : (
            <>
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              <span>Export</span>
            </>
          )}
        </button>
      </div>
    </nav>
    </>
  )
}
