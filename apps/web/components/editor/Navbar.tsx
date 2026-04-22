'use client'

import { useEffect, useState, useRef } from 'react'
import { toast } from 'sonner'
import Link from 'next/link'
import { SignInButton, SignUpButton, SignedIn, SignedOut, UserButton, useAuth, useUser } from '@clerk/nextjs'
import { useCreatorStatus } from '@/lib/hooks/useCreatorStatus'
import { useAvatarStore } from '@/lib/avatarStore'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { KeyboardShortcutsDialog } from '@/components/ui/KeyboardShortcutsDialog'
import AvatarSidebar from '@/components/editor/AvatarSidebar'
import { exportAvatarJSON } from '@/lib/avatarExport'
import { serializeAvatar } from '@/lib/avatarSerializer'
import { importAvatarJSON, validateImportedAvatar } from '@/lib/avatarImport'
import { hydrateStoreAsync } from '@/lib/avatarSerializer'
import { saveAvatarToCollection } from '@/lib/avatarCollection'
import { syncAvatarToCloud } from '@/lib/cloudSync'
import { generateAvatarThumbnail } from '@/lib/thumbnailGenerator'
import dynamic from 'next/dynamic'
import ExportAvatarModal from '@/components/editor/ExportAvatarModal'
import SkeletonDownloadModal from '@/components/editor/SkeletonDownloadModal'
// Lazy-loaded: chunk only downloads on first click of the dev menu item.
// In production the menu item is hidden so this chunk is never requested.
const ExportQualityDebug = dynamic(
  () => import('@/components/editor/ExportQualityDebug'),
  { ssr: false },
)
import NavMenu from '@/components/editor/NavMenu'
import PublishListingModal from '@/components/marketplace/PublishListingModal'
import UnpurchasedBitsModal from '@/components/editor/UnpurchasedBitsModal'
import ShareModal from '@/components/editor/ShareModal'

interface NavbarProps {
  isSaving?: boolean
  lastSaveTime?: Date | null
  storageUsage?: number
  startTour?: () => void
  startBitsTour?: () => void
  startCollectionsTour?: () => void
}

export default function Navbar({ isSaving = false, lastSaveTime = null, storageUsage = 0, startTour, startBitsTour, startCollectionsTour }: NavbarProps) {
  // Subscribe to Clerk auth state directly so the React Compiler (reactCompiler: true)
  // doesn't memoize away the re-render that happens when Clerk.js finishes loading.
  // Without this, SignedIn/SignedOut/UserButton stay invisible until something else
  // triggers a re-render (e.g. clicking Quick Load).
  const { isLoaded: _clerkLoaded } = useAuth()
  const { user, isSignedIn } = useUser()
  const subscriptionTier = (user?.publicMetadata?.tier as string | undefined) ?? 'free'
  const { isCreator } = useCreatorStatus()

  // Reload the Clerk user object on mount so publicMetadata (tier) is always
  // fresh from the server — guards against stale cached values after server-
  // side metadata changes (e.g. Stripe webhook downgrade).
  useEffect(() => {
    user?.reload()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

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
  const [showExportModal, setShowExportModal] = useState(false)
  const [showSkeletonModal, setShowSkeletonModal] = useState(false)
  // Dev-only: persist across HMR remounts so the panel stays open when Next.js
  // recompiles ExportQualityDebug's chunk after the first render.
  const [showExportQualityDebug, _setShowExportQualityDebug] = useState<boolean>(
    () => process.env.NODE_ENV === 'development' && typeof window !== 'undefined'
      ? !!(window as any).__ar_devDebugPanelOpen
      : false
  )
  const setShowExportQualityDebug = (val: boolean) => {
    if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
      ;(window as any).__ar_devDebugPanelOpen = val
    }
    _setShowExportQualityDebug(val)
  }
  const [showSellAvatarModal, setShowSellAvatarModal] = useState(false)
  const [showUnpurchasedModal, setShowUnpurchasedModal] = useState(false)
  const [showShareModal, setShowShareModal] = useState(false)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [hasOtdCredit, setHasOtdCredit] = useState(false)

  // On return from Stripe (same tab) — detect otd_session param, confirm pending credit
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (!params.has('otd_session')) return
    fetch('/api/one-time-download')
      .then((r) => r.json())
      .then((data) => {
        if (data.hasPending) {
          setHasOtdCredit(true)
          setShowExportModal(true)
          // Clean the URL without a page reload
          window.history.replaceState({}, '', window.location.pathname)
        }
      })
      .catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleOneTimeDownload() {
    if (!avatarId) return
    try {
      const res = await fetch('/api/one-time-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarId }),
      })
      const data = await res.json()
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl
      }
    } catch {
      // silent — user stays on the modal
    }
  }
  
  const fileInputRef = useRef<HTMLInputElement>(null)
  
  /**
   * Core save logic — called after purchase gate has been cleared
   */
  const executeSaveToCollection = async () => {
    setIsSavingToCollection(true)
    try {
      const thumbnail = await generateAvatarThumbnail()
      const updatedMetadata = {
        ...avatarMetadata,
        thumbnail: thumbnail || avatarMetadata.thumbnail,
      }
      const avatar = serializeAvatar(
        avatarId,
        avatarName,
        placedBits,
        updatedMetadata,
        createdDate
      )
      saveAvatarToCollection(avatar)
      await syncAvatarToCloud(avatar)
      markSaved()
      toast.success('Avatar saved', { description: `${avatarName} saved to collection` })
    } catch (error) {
      console.error('Save error:', error)
      toast.error('Save failed', { description: error instanceof Error ? error.message : 'Unknown error' })
    } finally {
      setIsSavingToCollection(false)
    }
  }

  /**
   * Handle save to collection
   */
  const handleSaveToCollection = async () => {
    if (isSavingToCollection) return

    // Check for unpurchased marketplace bits before saving
    const unpurchased = placedBits.filter(b => b.marketplaceItemId && !b.isPurchased)
    if (unpurchased.length > 0) {
      setShowUnpurchasedModal(true)
      return
    }

    await executeSaveToCollection()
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
   * Handle avatar rename (called by NavMenu)
   */
  const handleRename = (name: string) => {
    setAvatarName(name)
    toast.success('Avatar renamed')
  }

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
      
      {/* Export Avatar Modal */}
      <ExportAvatarModal
        isOpen={showExportModal}
        onClose={() => { setShowExportModal(false); setHasOtdCredit(false) }}
        onOneTimeDownload={isSignedIn ? handleOneTimeDownload : undefined}
        hasOtdCredit={hasOtdCredit}
        onOtdConsumed={() => setHasOtdCredit(false)}
      />

      {/* Skeleton Download Modal */}
      <SkeletonDownloadModal
        isOpen={showSkeletonModal}
        onClose={() => setShowSkeletonModal(false)}
      />

      {/* Export Quality Debug overlay — dev only */}
      {showExportQualityDebug && (
        <ExportQualityDebug onClose={() => setShowExportQualityDebug(false)} />
      )}

      {/* Sell Avatar Modal */}
      {showSellAvatarModal && avatarId && (
        <PublishListingModal
          itemId={avatarId}
          itemType="avatar"
          defaultTitle={avatarName}
          onClose={() => setShowSellAvatarModal(false)}
          onPublished={() => {
            toast.success('Avatar listed!', {
              description: `"${avatarName}" is pending marketplace review.`
            })
            setShowSellAvatarModal(false)
          }}
        />
      )}

      {/* Unpurchased Bits Modal — purchase gate shown on save */}
      {showUnpurchasedModal && (
        <UnpurchasedBitsModal
          onSaveReady={async () => {
            setShowUnpurchasedModal(false)
            await executeSaveToCollection()
          }}
          onCancel={() => setShowUnpurchasedModal(false)}
        />
      )}

      {/* Share Modal */}
      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        avatarName={avatarName}
        avatarId={avatarId}
      />
      
      <nav className="fixed top-2 sm:top-6 left-2 sm:left-6 right-2 sm:right-auto z-50 glass-pill rounded-full flex items-center gap-1 px-3 sm:px-4 h-10 sm:h-12">
        {/* ── Brand ── */}
        <h1 className="text-lg font-bold text-slate-800 pr-2 border-r border-blue-100">Atomic Rig</h1>

        {/* ── Hamburger menu (all tools) ── */}
        <NavMenu
          avatarName={avatarName}
          isDirty={isDirty}
          isSaving={isSaving}
          lastSaveTime={lastSaveTime}
          storageUsage={storageUsage}
          onNew={handleNewAvatar}
          onSave={handleSaveToCollection}
          isSavingToCollection={isSavingToCollection}
          onExportGLB={() => setShowExportModal(true)}
          glbExportEnabled={process.env.NEXT_PUBLIC_ENABLE_GLB_EXPORT === 'true'}
          otdCreditReady={hasOtdCredit}
          onShare={() => setShowShareModal(true)}
          shareDisabled={placedBits.length === 0}
          onExportQualityDebug={process.env.NODE_ENV === 'development' ? () => setShowExportQualityDebug(true) : undefined}
          onSellAvatar={isSignedIn ? () => setShowSellAvatarModal(true) : undefined}
          onUndo={undo}
          onRedo={redo}
          canUndo={canUndo}
          canRedo={canRedo}
          onRename={handleRename}
          onShowShortcuts={() => setShowShortcutsDialog(true)}
          onDownloadSkeleton={() => setShowSkeletonModal(true)}
          startTour={startTour}
          startBitsTour={startBitsTour}
          startCollectionsTour={startCollectionsTour}
        />

        {/* ── Quick Load (sidebar toggle) ── */}
        <button
          onClick={() => setShowSidebar(prev => !prev)}
          className="text-slate-600 hover:text-slate-900 transition-colors flex items-center gap-1.5 text-sm px-2 py-1 rounded-lg hover:bg-white/60"
          title="Quick load avatar (Ctrl/Cmd+B)"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
          </svg>
          <span className="hidden sm:inline">Quick Load</span>
        </button>

        {/* ── right-side items ── */}
        <div className="ml-auto flex items-center gap-3">
          {/* My Profile (signed in only) */}
          <SignedIn>
            {subscriptionTier !== 'free' && (
              <Link
                href="/upgrade"
                target="_blank"
                className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                  subscriptionTier === 'dev'
                    ? 'bg-violet-100 text-violet-700 ring-1 ring-violet-300'
                    : 'bg-blue-100 text-blue-700 ring-1 ring-blue-300'
                }`}
                title={`${subscriptionTier === 'dev' ? 'Dev' : 'Pro'} plan`}
              >
                {subscriptionTier === 'dev' ? 'Dev' : 'Pro'}
              </Link>
            )}
            {subscriptionTier === 'free' && (
              <button
                onClick={() => window.dispatchEvent(new CustomEvent('openUpgradePanel'))}
                className="text-xs font-medium text-slate-500 hover:text-blue-600 px-2 py-0.5 rounded-full hover:bg-blue-50 transition-colors"
                title="Upgrade your plan"
              >
                Upgrade
              </button>
            )}
            <Link
              href="/profile"
              className="text-slate-700 hover:text-slate-900 transition-colors flex items-center gap-1.5 text-sm px-2 py-1 rounded-lg hover:bg-white/60"
              title="My Profile"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              <span className="hidden sm:inline">My Profile</span>
            </Link>
            {isCreator && (
              <Link
                href="/creator/dashboard"
                className="text-emerald-700 hover:text-emerald-900 transition-colors flex items-center gap-1.5 text-sm px-2 py-1 rounded-lg hover:bg-emerald-50"
                title="Creator Dashboard"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
                <span className="hidden sm:inline">Dashboard</span>
              </Link>
            )}
          </SignedIn>

          {/* Clerk Authentication */}
          <div className="border-l border-blue-100 pl-3">
            <SignedOut>
              <div className="flex items-center gap-2 bg-blue-50/80 rounded-full px-2 py-0.5 ring-1 ring-blue-200/70">
                <SignInButton mode="modal">
                  <button
                    data-testid="navbar-sign-in"
                    className="px-3 py-1 text-blue-600 hover:text-blue-800 font-medium text-sm transition-colors"
                  >
                    Sign In
                  </button>
                </SignInButton>
                <SignUpButton mode="modal">
                  <button
                    data-testid="navbar-sign-up"
                    className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-full transition-colors shadow-sm shadow-blue-300/60"
                  >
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
    </>  )
}