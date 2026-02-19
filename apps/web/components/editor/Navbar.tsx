'use client'

import { useEffect, useState, useRef } from 'react'
import { toast } from 'sonner'
import Link from 'next/link'
import { SignInButton, SignUpButton, SignedIn, SignedOut, UserButton } from '@clerk/nextjs'
import { useAvatarStore } from '@/lib/avatarStore'
import { AutoSaveIndicator } from '@/components/ui/AutoSaveIndicator'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { KeyboardShortcutsDialog } from '@/components/ui/KeyboardShortcutsDialog'
import AvatarSidebar from '@/components/editor/AvatarSidebar'
import { exportAvatarJSON } from '@/lib/avatarExport'
import { serializeAvatar } from '@/lib/avatarSerializer'
import { importAvatarJSON, validateImportedAvatar } from '@/lib/avatarImport'
import { hydrateStoreAsync } from '@/lib/avatarSerializer'
import { saveAvatarToCollection } from '@/lib/avatarCollection'
import { generateThumbnailFromViewport } from '@/lib/thumbnailGenerator'
import ExportGLBModal from '@/components/editor/ExportGLBModal'

interface NavbarProps {
  isSaving?: boolean
  lastSaveTime?: Date | null
  storageUsage?: number
}

export default function Navbar({ isSaving = false, lastSaveTime = null, storageUsage = 0 }: NavbarProps) {
  const avatarName = useAvatarStore((state) => state.avatarName)
  const setAvatarName = useAvatarStore((state) => state.setAvatarName)
  const isDirty = useAvatarStore((state) => state.isDirty)
  const avatarId = useAvatarStore((state) => state.avatarId)
  const placedBits = useAvatarStore((state) => state.placedBits)
  const avatarMetadata = useAvatarStore((state) => state.avatarMetadata)
  const createdDate = useAvatarStore((state) => state.createdDate)
  const markSaved = useAvatarStore((state) => state.markSaved)
  const newAvatar = useAvatarStore((state) => state.newAvatar)
  const undo = useAvatarStore((state) => state.undo)
  const redo = useAvatarStore((state) => state.redo)
  const canUndo = useAvatarStore((state) => state.canUndo())
  const canRedo = useAvatarStore((state) => state.canRedo())
  
  const [isExporting, setIsExporting] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [isSavingToCollection, setIsSavingToCollection] = useState(false)
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false)
  const [showNewAvatarDialog, setShowNewAvatarDialog] = useState(false)
  const [showShortcutsDialog, setShowShortcutsDialog] = useState(false)
  const [showSidebar, setShowSidebar] = useState(false)
  const [showExportGLBModal, setShowExportGLBModal] = useState(false)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [isEditingName, setIsEditingName] = useState(false)
  const [editedName, setEditedName] = useState(avatarName)
  
  const fileInputRef = useRef<HTMLInputElement>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)
  
  /**
   * Handle save to collection
   */
  const handleSaveToCollection = async () => {
    if (isSavingToCollection) return
    
    setIsSavingToCollection(true)
    
    try {
      // Generate thumbnail from viewport
      const thumbnail = await generateThumbnailFromViewport()
      
      // Update metadata with thumbnail
      const updatedMetadata = {
        ...avatarMetadata,
        thumbnail: thumbnail || avatarMetadata.thumbnail,
      }
      
      // Serialize avatar
      const avatar = serializeAvatar(
        avatarId,
        avatarName,
        placedBits,
        updatedMetadata,
        createdDate
      )
      
      // Save to collection
      saveAvatarToCollection(avatar)
      
      // Mark as saved
      markSaved()
      
      toast.success('Avatar saved', {
        description: `${avatarName} saved to collection`
      })
    } catch (error) {
      console.error('Save error:', error)
      toast.error('Save failed', {
        description: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      setIsSavingToCollection(false)
    }
  }
  
  /**
   * Handle new avatar
   */
  const handleNewAvatar = () => {
    if (isDirty) {
      setShowNewAvatarDialog(true)
    } else {
      newAvatar()
      toast.success('New avatar created')
    }
  }
  
  /**
   * Confirm new avatar (discard changes)
   */
  const handleConfirmNewAvatar = () => {
    setShowNewAvatarDialog(false)
    newAvatar()
    toast.success('New avatar created')
  }
  
  /**
   * Handle avatar name edit
   */
  const handleNameClick = () => {
    setEditedName(avatarName)
    setIsEditingName(true)
  }
  
  const handleNameBlur = () => {
    setIsEditingName(false)
    if (editedName.trim() && editedName !== avatarName) {
      setAvatarName(editedName.trim())
      toast.success('Avatar renamed')
    }
  }
  
  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      nameInputRef.current?.blur()
    } else if (e.key === 'Escape') {
      setEditedName(avatarName)
      setIsEditingName(false)
    }
  }
  
  // Focus input when editing starts
  useEffect(() => {
    if (isEditingName && nameInputRef.current) {
      nameInputRef.current.focus()
      nameInputRef.current.select()
    }
  }, [isEditingName])
  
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
      
      // Load into store (wait for skeleton)
      const result = await hydrateStoreAsync(avatar)
      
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
   * Keyboard shortcut handler
   */
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl/Cmd+S - Save to collection (changed from export)
      if ((e.ctrlKey || e.metaKey) && e.key === 's' && !e.shiftKey) {
        e.preventDefault()
        handleSaveToCollection()
      }
      // Ctrl/Cmd+Shift+S - Export JSON
      else if ((e.ctrlKey || e.metaKey) && e.key === 's' && e.shiftKey) {
        e.preventDefault()
        handleExport()
      }
      // Ctrl/Cmd+N - New avatar
      else if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault()
        handleNewAvatar()
      }
      // Ctrl/Cmd+/ or ? - Show keyboard shortcuts
      else if ((e.ctrlKey || e.metaKey) && (e.key === '/' || e.key === '?')) {
        e.preventDefault()
        setShowShortcutsDialog(true)
      }
      // Ctrl/Cmd+B - Toggle sidebar
      else if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
        e.preventDefault()
        setShowSidebar(prev => !prev)
      }
    }
    
    window.addEventListener('keydown', handleKeyDown)
    
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarId, avatarName, placedBits, avatarMetadata, createdDate, isDirty, isExporting, isSavingToCollection])
  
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
      
      {/* New Avatar Dialog */}
      <ConfirmDialog
        isOpen={showNewAvatarDialog}
        title="Unsaved Changes"
        message="You have unsaved changes. Creating a new avatar will discard them. Continue?"
        confirmText="Discard & Create New"
        cancelText="Cancel"
        confirmVariant="danger"
        onConfirm={handleConfirmNewAvatar}
        onCancel={() => setShowNewAvatarDialog(false)}
      />
      
      {/* Keyboard Shortcuts Dialog */}
      <KeyboardShortcutsDialog
        isOpen={showShortcutsDialog}
        onClose={() => setShowShortcutsDialog(false)}
      />
      
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        onChange={handleFileSelect}
        className="hidden"
      />
      
      {/* Export GLB Modal */}
      <ExportGLBModal
        isOpen={showExportGLBModal}
        onClose={() => setShowExportGLBModal(false)}
      />
      
      <nav className="fixed top-6 left-6 z-50 glass-pill rounded-full flex items-center gap-1 px-4 h-12">
      <div className="flex items-center gap-4">
        <h1 className="text-lg font-bold text-slate-800 pr-2 border-r border-blue-100">RoboMill</h1>
        
        <div className="flex items-center gap-3">
          {/* Quick Load Sidebar Toggle */}
          <button
            onClick={() => setShowSidebar(prev => !prev)}
            className="text-slate-600 hover:text-slate-900 transition-colors flex items-center gap-1.5 text-sm"
            title="Quick load avatar (Ctrl/Cmd+B)"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
            </svg>
            Quick Load
          </button>
          
          {/* New Avatar Button */}
          <button 
            onClick={handleNewAvatar}
            className="text-slate-600 hover:text-slate-900 transition-colors flex items-center gap-1.5 text-sm"
            title="Create new avatar (Ctrl/Cmd+N)"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            New
          </button>
          
          {/* Divider */}
          <div className="h-6 w-px bg-blue-100"></div>
          
          {/* Undo Button */}
          <button 
            onClick={undo}
            disabled={!canUndo}
            className="text-slate-700 hover:text-slate-900 transition-colors flex items-center gap-1.5 text-sm disabled:opacity-30 disabled:cursor-not-allowed"
            title="Undo (Ctrl/Cmd+Z)"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
            </svg>
            Undo
          </button>
          
          {/* Redo Button */}
          <button 
            onClick={redo}
            disabled={!canRedo}
            className="text-slate-700 hover:text-slate-900 transition-colors flex items-center gap-1.5 text-sm disabled:opacity-30 disabled:cursor-not-allowed"
            title="Redo (Ctrl/Cmd+Y)"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 10h-10a8 8 0 00-8 8v2m18-10l-6 6m6-6l-6-6" />
            </svg>
            Redo
          </button>
        </div>
      </div>
      
      <div className="ml-auto flex items-center gap-4">
        {/* Avatar Name (Editable) */}
        <div className="flex items-center gap-2 px-3 py-1.5 bg-white/90 rounded-xl border border-blue-200">
          <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          {isEditingName ? (
            <input
              ref={nameInputRef}
              type="text"
              value={editedName}
              onChange={(e) => setEditedName(e.target.value)}
              onBlur={handleNameBlur}
              onKeyDown={handleNameKeyDown}
              className="text-sm font-medium text-slate-700 bg-transparent border-none outline-none w-40"
              maxLength={50}
            />
          ) : (
            <button
              onClick={handleNameClick}
              className="text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors"
              title="Click to rename"
            >
              {avatarName}
            </button>
          )}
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
        <button 
          onClick={handleSaveToCollection}
          disabled={isSavingToCollection}
          className="px-3 py-1 blue-glow-btn disabled:opacity-50 disabled:cursor-not-allowed text-sm rounded-full transition-colors flex items-center gap-1.5"
          title="Save to collection (Ctrl/Cmd+S)"
        >
          {isSavingToCollection ? (
            <>
              <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/>
              </svg>
              <span>Saving...</span>
            </>
          ) : (
            <>
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
              </svg>
              <span>Save</span>
            </>
          )}
        </button>
        <button 
          onClick={handleImportClick}
          disabled={isImporting}
          className="px-3 py-1 bg-white/60 hover:bg-slate-100 border border-blue-100 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 text-sm rounded-xl transition-colors flex items-center gap-1.5"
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
          className="px-3 py-1 bg-white/60 hover:bg-slate-100 border border-blue-100 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 text-sm rounded-xl transition-colors flex items-center gap-1.5"
          title="Export avatar as JSON (Ctrl/Cmd+Shift+S)"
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
        <button
          onClick={() => setShowExportGLBModal(true)}
          className="px-3 py-1 blue-glow-btn text-sm rounded-full flex items-center gap-1.5"
          title="Download avatar as GLB (VRChat, Unity, etc.)"
        >
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          <span>Download GLB</span>
          {process.env.NEXT_PUBLIC_ENABLE_GLB_EXPORT !== 'true' && (
            <span className="ml-0.5 text-xs bg-yellow-500 text-black px-1 rounded font-semibold">PRO</span>
          )}
        </button>
        
        {/* Help / Keyboard Shortcuts Button */}
        <button
          onClick={() => setShowShortcutsDialog(true)}
          className="px-2 py-1 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
          title="Keyboard shortcuts (Ctrl/Cmd+/)"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </button>
        
        {/* Docs Link */}
        <Link 
          href="/docs"
          className="text-slate-700 hover:text-slate-900 transition-colors flex items-center gap-1.5 text-sm px-3 py-1 rounded hover:bg-slate-100"
          title="Documentation"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
          </svg>
          Docs
        </Link>
        
        {/* My Profile Link (Signed In Only) */}
        <SignedIn>
          <Link 
            href="/profile"
            className="text-slate-700 hover:text-slate-900 transition-colors flex items-center gap-1.5 text-sm px-3 py-1 rounded hover:bg-slate-100"
            title="My Profile"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
            My Profile
          </Link>
        </SignedIn>
        
        {/* Clerk Authentication */}
        <div className="ml-2 border-l border-blue-100 pl-2">
          <SignedOut>
            <div className="flex items-center gap-2">
              <SignInButton mode="modal">
                <button className="px-3 py-1 text-slate-600 hover:text-slate-800 text-sm transition-colors">
                  Sign In
                </button>
              </SignInButton>
              <SignUpButton mode="modal">
                <button className="px-3 py-1 blue-glow-btn text-sm rounded-full transition-colors">
                  Sign Up
                </button>
              </SignUpButton>
            </div>
          </SignedOut>
          <SignedIn>
            <UserButton 
              appearance={{
                elements: {
                  avatarBox: "w-8 h-8"
                }
              }}
            />
          </SignedIn>
        </div>
      </div>
    </nav>
    
    {/* Avatar Sidebar */}
    <AvatarSidebar
      isOpen={showSidebar}
      onClose={() => setShowSidebar(false)}
      onLoadStart={() => setIsImporting(true)}
      onLoadComplete={() => setIsImporting(false)}
    />
    </>
  )
}
