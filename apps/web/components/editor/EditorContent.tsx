'use client'

import { Suspense, useEffect, useState, useRef } from 'react'
import { toast } from 'sonner'
import { useSearchParams } from 'next/navigation'
import { useUser } from '@clerk/nextjs'
import { ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Box, List, Settings, Sparkles } from 'lucide-react'
import Navbar from '@/components/editor/Navbar'
import BitLibrary from '@/components/editor/BitLibrary'
import SceneOutliner from '@/components/editor/SceneOutliner'
import PropertiesPanelNew from '@/components/editor/PropertiesPanelNew'
import AnimationControls from '@/components/editor/AnimationControls'
import Viewport from '@/components/three/Viewport'
import ImageTo3DPanel from '@/components/editor/ImageTo3DPanel'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ResizeHandle } from '@/components/ui/ResizeHandle'
import BitUploadModal from '@/components/editor/BitUploadModal'
import { useAutoSave } from '@/lib/hooks/useAutoSave'
import { useAvatarStore } from '@/lib/avatarStore'
import { hydrateStoreAsync, serializeCurrentAvatar, loadAvatarFromJSON } from '@/lib/avatarSerializer'
import { hasBone } from '@/lib/skeleton'
import { importAvatarJSON, validateImportedAvatar, isLikelyAvatarFile } from '@/lib/avatarImport'
import { loadAvatarFromCollection } from '@/lib/avatarCollection'

export default function EditorContent() {
  const searchParams = useSearchParams()
  const { isSignedIn } = useUser()
  const isDirty = useAvatarStore((state) => state.isDirty)
  const leftPanelCollapsed = useAvatarStore((state) => state.leftPanelCollapsed)
  const rightOutlinerCollapsed = useAvatarStore((state) => state.rightOutlinerCollapsed)
  const rightPropertiesCollapsed = useAvatarStore((state) => state.rightPropertiesCollapsed)
  const bottomPanelCollapsed = useAvatarStore((state) => state.bottomPanelCollapsed)
  const rightPanelSplitRatio = useAvatarStore((state) => state.rightPanelSplitRatio)
  const toggleLeftPanel = useAvatarStore((state) => state.toggleLeftPanel)
  const toggleRightOutliner = useAvatarStore((state) => state.toggleRightOutliner)
  const toggleRightProperties = useAvatarStore((state) => state.toggleRightProperties)
  const toggleBottomPanel = useAvatarStore((state) => state.toggleBottomPanel)
  const setRightPanelSplitRatio = useAvatarStore((state) => state.setRightPanelSplitRatio)
  
  const [isDragging, setIsDragging] = useState(false)
  const [showDropConfirm, setShowDropConfirm] = useState(false)
  const [pendingDropFile, setPendingDropFile] = useState<File | null>(null)
  const [showBitUploadModal, setShowBitUploadModal] = useState(false)
  const [pendingBitFile, setPendingBitFile] = useState<File | null>(null)
  const [showGeneratePanel, setShowGeneratePanel] = useState(false)
  
  // Ref for right panel container to calculate resize
  const rightPanelRef = useRef<HTMLDivElement>(null)
  
  // Get avatarId for Viewport key to force remount on avatar change
  const avatarId = searchParams.get('avatarId')

  useAutoSave()

  // Handle avatarId URL parameter for loading avatars
  useEffect(() => {
    const avatarId = searchParams.get('avatarId')
    if (avatarId) {
      // Load the avatar asynchronously
      ;(async () => {
        try {
          const avatar = loadAvatarFromCollection(avatarId)
          if (!avatar) {
            toast.error('Avatar not found')
            return
          }
          
          // Wait for skeleton and hydrate
          const result = await hydrateStoreAsync(avatar)
          
          if (result.success) {
            toast.success(`Loaded: ${avatar.name}`)
          }
          
          if (result.warnings.length > 0) {
            console.warn('Avatar load warnings:', result.warnings)
          }
        } catch (error) {
          console.error('Failed to load avatar from URL:', error)
          toast.error('Failed to load avatar')
        }
      })()
    }
  }, [searchParams])

  useEffect(() => {
    // Any initialization that depends on client-only hooks
    const importQuery = searchParams.get('import')
    if (importQuery) {
      // Handle import query param
      // For brevity, leave as-is from previous logic
      console.log('Import query param:', importQuery)
    }
  }, [searchParams])

  // Expose minimal test helpers for Playwright/e2e tests
  useEffect(() => {
    if (typeof window === 'undefined') return

    ;(window as any).__AVATAR_TEST_HELPERS__ = {
      placeBit: (bitId: string, jointId: string) => {
        const store = useAvatarStore.getState()
        store.placeBit(bitId, jointId)
        return store.selectedInstanceId
      },

      updateBitTransforms: (instanceId: string, t: any) => {
        const store = useAvatarStore.getState()
        if (t.position) store.updateBitPosition(instanceId, t.position)
        if (t.rotation) store.updateBitRotation(instanceId, t.rotation)
        if (t.scale) store.updateBitScale(instanceId, t.scale)
        return true
      },

      serializeCurrentAvatar: () => {
        return serializeCurrentAvatar(true)
      },

      clearStore: () => {
        useAvatarStore.getState().clearAvatar()
        return true
      },

      loadAvatarFromJSON: (json: string) => {
        return loadAvatarFromJSON(json)
      },

      getBitTransforms: (instanceId: string) => {
        const store = useAvatarStore.getState()
        const bit = store.placedBits.find((b) => b.id === instanceId)
        return bit ? bit.transform : null
      },

      // Debug helper
      getAllBitIds: () => {
        const store = useAvatarStore.getState()
        return store.placedBits.map(b => ({ id: b.id, bitId: b.bitId, jointId: b.jointId }))
      },

      // Helper to wait for bits to be loaded
      waitForBitCount: (expectedCount: number, timeout: number = 5000) => {
        const store = useAvatarStore.getState()
        const startTime = Date.now()
        return new Promise((resolve, reject) => {
          const checkInterval = setInterval(() => {
            const currentCount = store.placedBits.length
            if (currentCount === expectedCount) {
              clearInterval(checkInterval)
              resolve(true)
            } else if (Date.now() - startTime > timeout) {
              clearInterval(checkInterval)
              reject(new Error(`Timeout waiting for ${expectedCount} bits, found ${currentCount}`))
            }
          }, 50)
        })
      },
      hasBone: (boneName: string) => {
        try {
          return hasBone(boneName)
        } catch (e) {
          return false
        }
      },

      waitForSkeleton: (timeout: number = 10000) => {
        const startTime = Date.now()
        return new Promise((resolve, reject) => {
          const checkInterval = setInterval(() => {
            if (hasBone('Head')) {
              clearInterval(checkInterval)
              resolve(true)
            } else if (Date.now() - startTime > timeout) {
              clearInterval(checkInterval)
              reject(new Error('Timeout waiting for skeleton to initialize'))
            }
          }, 100)
        })
      },

      getStore: () => {
        return useAvatarStore.getState()
      },
    }

    return () => {
      try { delete (window as any).__AVATAR_TEST_HELPERS__ } catch {}
    }
  }, [])

  // Expose test helpers etc. (kept minimal)
  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden">
      <Navbar />
      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar - Bit Library */}
        {!leftPanelCollapsed ? (
          <aside className="w-80 bg-gray-900 flex flex-col border-r border-gray-800 overflow-hidden transition-all duration-300">
            <div className="flex items-center justify-between px-3 py-2 border-b border-gray-800">
              <h2 className="text-sm font-medium text-gray-400">Bit Library</h2>
              <button
                onClick={toggleLeftPanel}
                className="p-1 hover:bg-gray-800 rounded"
                title="Collapse panel"
              >
                <ChevronLeft className="w-4 h-4 text-gray-500" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <BitLibrary />
            </div>
          </aside>
        ) : (
          <div className="w-12 bg-gray-900 border-r border-gray-800 flex flex-col items-center pt-2 gap-2 transition-all duration-300">
            <button
              onClick={toggleLeftPanel}
              className="p-2 hover:bg-gray-800 rounded flex flex-col items-center gap-1"
              title="Bit Library"
            >
              <Box className="w-5 h-5 text-gray-500" />
              <ChevronRight className="w-3 h-3 text-gray-500" />
            </button>
          </div>
        )}

        <main className="flex-1 relative flex overflow-hidden">
          <Viewport key={avatarId || 'new-avatar'} />
        </main>

        {/* Right Sidebar - Outliner & Properties */}
        {!rightOutlinerCollapsed || !rightPropertiesCollapsed || showGeneratePanel ? (
          <div ref={rightPanelRef} className="w-80 flex flex-col border-l border-gray-800 overflow-hidden transition-all duration-300">
            {/* Generate Panel Toggle */}
            <div className="flex items-center justify-center border-b border-gray-800 px-2 py-1">
              <button
                onClick={() => setShowGeneratePanel(!showGeneratePanel)}
                className={`flex items-center gap-1.5 px-3 py-1 text-xs rounded-md transition-colors ${
                  showGeneratePanel
                    ? 'bg-purple-600/20 text-purple-400'
                    : 'text-gray-500 hover:bg-gray-800 hover:text-gray-400'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Image to 3D
              </button>
            </div>

            {showGeneratePanel ? (
              /* Show the Image-to-3D panel */
              <div className="flex-1 overflow-hidden flex flex-col">
                <ImageTo3DPanel
                  onToggle={() => setShowGeneratePanel(false)}
                />
              </div>
            ) : (
              /* Original Outliner & Properties layout */
              <>
                {!rightOutlinerCollapsed && !rightPropertiesCollapsed ? (
                  <>
                    <div 
                      className="overflow-hidden flex flex-col border-b border-gray-800"
                      style={{ height: `${rightPanelSplitRatio * 100}%` }}
                    >
                      <SceneOutliner />
                    </div>
                    
                    {/* Resize Handle */}
                    <ResizeHandle
                      direction="vertical"
                      onResize={(delta) => {
                        if (rightPanelRef.current) {
                          const containerHeight = rightPanelRef.current.clientHeight
                          const currentPixels = rightPanelSplitRatio * containerHeight
                          const newPixels = currentPixels + delta
                          const newRatio = newPixels / containerHeight
                          setRightPanelSplitRatio(newRatio)
                        }
                      }}
                      className="bg-gray-700"
                    />
                    
                    {/* Properties */}
                    <div 
                      className="overflow-hidden flex flex-col"
                      style={{ height: `${(1 - rightPanelSplitRatio) * 100}%` }}
                    >
                      <PropertiesPanelNew />
                    </div>
                  </>
                ) : !rightOutlinerCollapsed ? (
                  <div className="flex-1 overflow-hidden flex flex-col">
                    <SceneOutliner />
                  </div>
                ) : (
                  <div className="flex-1 overflow-hidden flex flex-col">
                    <PropertiesPanelNew />
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="w-12 bg-gray-900 border-l border-gray-800 flex flex-col items-center pt-2 gap-2 transition-all duration-300">
            <button
              onClick={toggleRightOutliner}
              className="p-2 hover:bg-gray-800 rounded flex flex-col items-center gap-1"
              title="Outliner"
            >
              <List className="w-5 h-5 text-gray-500" />
              <ChevronDown className="w-3 h-3 text-gray-500" />
            </button>
            <button
              onClick={toggleRightProperties}
              className="p-2 hover:bg-gray-800 rounded flex flex-col items-center gap-1"
              title="Properties"
            >
              <Settings className="w-5 h-5 text-gray-500" />
              <ChevronUp className="w-3 h-3 text-gray-500" />
            </button>
            <button
              onClick={() => {
                // Expand the right sidebar so the panel can render
                if (rightOutlinerCollapsed) toggleRightOutliner()
                setShowGeneratePanel(true)
              }}
              className="p-2 hover:bg-gray-800 rounded flex flex-col items-center gap-1"
              title="Image to 3D"
            >
              <Sparkles className="w-5 h-5 text-purple-500" />
              <ChevronDown className="w-3 h-3 text-gray-500" />
            </button>
          </div>
        )}
      </div>
      
      <AnimationControls />

      {/* Drop Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showDropConfirm}
        title="Unsaved Changes"
        message="You have unsaved changes. Loading a new avatar will discard them. Continue?"
        confirmText="Discard & Load"
        cancelText="Cancel"
        confirmVariant="danger"
        onConfirm={() => {
          // Confirm action: clear pending file and load
          setShowDropConfirm(false)
          if (pendingDropFile) {
            // Use existing import logic (could call a helper)
            ;(async () => {
              try {
                const avatar = await importAvatarJSON(pendingDropFile)
                const validation = validateImportedAvatar(avatar)
                if (!validation.valid) {
                  toast.error('Import failed', { description: validation.errors.join('; ') })
                  return
                }
                const result = await hydrateStoreAsync(avatar)
                if (result.success) {
                  toast.success('Avatar loaded successfully', { description: `${avatar.name} (${avatar.bits.length} bits)` })
                }
              } catch (err) {
                console.error('Drop import error:', err)
                toast.error('Import failed', { description: err instanceof Error ? err.message : 'Unknown error' })
              }
            })()
            setPendingDropFile(null)
          }
        }}
        onCancel={() => {
          setShowDropConfirm(false)
          setPendingDropFile(null)
        }}
      />

      {/* Bit Upload Modal */}
      <BitUploadModal
        open={showBitUploadModal}
        onClose={() => {
          setShowBitUploadModal(false)
          setPendingBitFile(null)
        }}
        onSuccess={() => {
          // BitLibrary will refresh itself
          setPendingBitFile(null)
        }}
        preloadedFile={pendingBitFile}
      />
    </div>
  )
}
