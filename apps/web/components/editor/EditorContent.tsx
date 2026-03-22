'use client'

import { useEffect, useState, useRef } from 'react'
import { toast } from 'sonner'
import { useSearchParams } from 'next/navigation'
import { useUser } from '@clerk/nextjs'
import Navbar from '@/components/editor/Navbar'
import RightPanel from '@/components/editor/RightPanel'
import AnimationControls from '@/components/editor/AnimationControls'
import OnboardingTour from '@/components/editor/OnboardingTour'
import Viewport from '@/components/three/Viewport'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import BitUploadModal from '@/components/editor/BitUploadModal'
import FeedbackWidget from '@/components/editor/FeedbackWidget'
import { useAutoSave } from '@/lib/hooks/useAutoSave'
import { useAvatarStore } from '@/lib/avatarStore'
import { hydrateStoreAsync, serializeCurrentAvatar, loadAvatarFromJSON } from '@/lib/avatarSerializer'
import { hasBone, isBoneObjectReady } from '@/lib/skeleton'
import { getSkeletonGLTFScene } from '@/lib/glbExport'
import { importAvatarJSON, validateImportedAvatar, isLikelyAvatarFile } from '@/lib/avatarImport'
import { loadAvatarFromCollection, saveAvatarToCollection } from '@/lib/avatarCollection'

export default function EditorContent() {
  const searchParams = useSearchParams()
  const { isSignedIn } = useUser()
  const isDirty = useAvatarStore((state) => state.isDirty)

  const startTourRef = useRef<(() => void) | null>(null)

  const [isDragging, setIsDragging] = useState(false)
  const [showDropConfirm, setShowDropConfirm] = useState(false)
  const [pendingDropFile, setPendingDropFile] = useState<File | null>(null)
  const [showBitUploadModal, setShowBitUploadModal] = useState(false)
  const [pendingBitFile, setPendingBitFile] = useState<File | null>(null)
  const [showGeneratePanel, setShowGeneratePanel] = useState(false)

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

      newAvatar: () => {
        useAvatarStore.getState().newAvatar()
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

      hasBoneObject: (boneName: string) => {
        try {
          return isBoneObjectReady(boneName)
        } catch (e) {
          return false
        }
      },

      waitForSkeleton: (timeout: number = 10000) => {
        const startTime = Date.now()
        return new Promise((resolve, reject) => {
          const checkInterval = setInterval(() => {
            // Must match the same condition as waitForSkeleton() in avatarSerializer.ts:
            // both the skeleton metadata map AND the Three.js bone-object map must be ready.
            if (hasBone('Head') && isBoneObjectReady('Head')) {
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

      // Save a serialized avatar to the local collection (avoids needing path
      // aliases in page.evaluate dynamic imports which don't work in Playwright)
      saveAvatarToCollection: (avatarJSON: string) => {
        const avatar = JSON.parse(avatarJSON)
        return saveAvatarToCollection(avatar)
      },

      // Load an avatar from the local collection and hydrate the store.
      // Used by test helpers to replicate the quick-load sidebar path.
      loadAvatarAndHydrate: async (avatarId: string) => {
        const avatar = loadAvatarFromCollection(avatarId)
        if (!avatar) return { success: false, error: 'Avatar not found' }
        return hydrateStoreAsync(avatar)
      },

      /**
       * Wait until at least `minMeshes` non-skinned, non-helper meshes from
       * placed bits are present in the live Three.js scene (parented to bones).
       *
       * This is needed in tests that call `collectLiveScene()` right after
       * `placeBit()`, because model loading and bone-parenting are async.
       * Resolves with the actual mesh count found, or rejects on timeout.
       */
      waitForBitMeshInScene: (minMeshes = 1, timeout = 15_000): Promise<number> => {
        const startTime = Date.now()
        return new Promise((resolve, reject) => {
          const interval = setInterval(() => {
            const skeletonScene = getSkeletonGLTFScene()
            const root = skeletonScene?.parent
            if (root) {
              let count = 0
              root.traverse((child: any) => {
                if (!child.isMesh) return
                if (child.isSkinnedMesh) return
                if (child.userData.isBoneHelper || child.userData.isBoneHandle || child.userData.isSelectionOutline) return
                count++
              })
              if (count >= minMeshes) {
                clearInterval(interval)
                resolve(count)
                return
              }
            }
            if (Date.now() - startTime > timeout) {
              clearInterval(interval)
              reject(new Error(`Timeout: expected >= ${minMeshes} bit mesh(es) in scene`))
            }
          }, 100)
        })
      },
    }

    return () => {
      try { delete (window as any).__AVATAR_TEST_HELPERS__ } catch {}
    }
  }, [])

  // Expose test helpers etc. (kept minimal)
  return (
    <div
      className="relative w-screen h-screen overflow-hidden viewport-grid"
      style={{ background: 'var(--color-page-bg)' }}
      onDragOver={(e) => {
        e.preventDefault()
        if (!isDragging) setIsDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false)
        }
      }}
      onDrop={async (e) => {
        e.preventDefault()
        setIsDragging(false)
        const files = Array.from(e.dataTransfer.files)
        const jsonFile = files.find(f => f.name.endsWith('.json'))
        const glbFile = files.find(f => f.name.endsWith('.glb'))

        if (jsonFile) {
          if (!isLikelyAvatarFile(jsonFile)) {
            toast.error('Not a valid avatar file')
            return
          }
          if (isDirty) {
            setPendingDropFile(jsonFile)
            setShowDropConfirm(true)
          } else {
            try {
              const avatar = await importAvatarJSON(jsonFile)
              const validation = validateImportedAvatar(avatar)
              if (!validation.valid) {
                toast.error('Import failed', { description: validation.errors.join('; ') })
                return
              }
              const result = await hydrateStoreAsync(avatar)
              if (result.success) {
                toast.success('Avatar loaded', { description: `${avatar.name} (${avatar.bits.length} bits)` })
              }
            } catch (err) {
              toast.error('Import failed', { description: err instanceof Error ? err.message : 'Unknown error' })
            }
          }
        } else if (glbFile) {
          setPendingBitFile(glbFile)
          setShowBitUploadModal(true)
        }
      }}
    >
      {/* Decorative blue bloom behind avatar */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
        <div className="w-72 h-[28rem] rounded-full blur-[100px] bg-blue-400/10 -translate-x-20 -translate-y-6" />
      </div>

      {/* Full-screen 3D Viewport */}
      <main className="absolute inset-0 z-0">
        <Viewport key={avatarId || 'new-avatar'} />
      </main>

      {/* Floating Navbar (glass pill, top-left) */}
      <Navbar startTour={() => startTourRef.current?.()} />

      {/* Floating Right Panel (glass panel, right side) */}
      <RightPanel
        showGeneratePanel={showGeneratePanel}
        setShowGeneratePanel={setShowGeneratePanel}
        onOpenBitUpload={(file?: File) => {
          if (file) setPendingBitFile(file)
          setShowBitUploadModal(true)
        }}
      />

      {/* Floating Bottom Animation Controls */}
      <AnimationControls />

      {/* Onboarding Tour */}
      <OnboardingTour onRegisterStart={(fn) => { startTourRef.current = fn }} />

      {/* Drop overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-30 border-4 border-blue-400/60 border-dashed rounded-2xl pointer-events-none flex items-center justify-center">
          <div className="glass-pill px-8 py-4 rounded-2xl text-blue-600 font-semibold text-sm">
            Drop avatar JSON or GLB here
          </div>
        </div>
      )}

      {/* Drop Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showDropConfirm}
        title="Unsaved Changes"
        message="You have unsaved changes. Loading a new avatar will discard them. Continue?"
        confirmText="Discard & Load"
        cancelText="Cancel"
        confirmVariant="danger"
        onConfirm={() => {
          setShowDropConfirm(false)
          if (pendingDropFile) {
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

      {/* Feedback Widget */}
      <FeedbackWidget />

      {/* Bit Upload Modal */}
      <BitUploadModal
        open={showBitUploadModal}
        onClose={() => {
          setShowBitUploadModal(false)
          setPendingBitFile(null)
        }}
        onSuccess={() => {
          setShowBitUploadModal(false)
          setPendingBitFile(null)
        }}
        preloadedFile={pendingBitFile}
      />
    </div>
  )
}
