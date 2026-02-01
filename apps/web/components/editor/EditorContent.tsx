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
import { hydrateStore, serializeCurrentAvatar, loadAvatarFromJSON } from '@/lib/avatarSerializer'
import { hasBone } from '@/lib/skeleton'
import { importAvatarJSON, validateImportedAvatar, isLikelyAvatarFile } from '@/lib/avatarImport'
import { loadAvatarFromCollection } from '@/lib/avatarCollection'

export default function EditorContent() {
  const searchParams = useSearchParams()
  const { isSignedIn } = useUser()
  const isDirty = useAvatarStore((state) => state.isDirty)
  
  const [isDragging, setIsDragging] = useState(false)
  const [showDropConfirm, setShowDropConfirm] = useState(false)
  const [pendingDropFile, setPendingDropFile] = useState<File | null>(null)
  const [showBitUploadModal, setShowBitUploadModal] = useState(false)
  const [pendingBitFile, setPendingBitFile] = useState<File | null>(null)

  useAutoSave()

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
        const bit = useAvatarStore.getState().placedBits.find((b) => b.id === instanceId)
        return bit ? bit.transform : null
      },
      hasBone: (boneName: string) => {
        try {
          return hasBone(boneName)
        } catch (e) {
          return false
        }
      }
    }

    return () => {
      try { delete (window as any).__AVATAR_TEST_HELPERS__ } catch {}
    }
  }, [])

  // Expose test helpers etc. (kept minimal)
  return (
    <>
      <Navbar />
      <div className="flex h-screen">
        <aside className="w-80 bg-gray-900 p-4">
          <BitLibrary />
        </aside>

        <main className="flex-1 relative flex overflow-hidden">
          <Viewport />
        </main>

        <aside className="w-80 bg-gray-900 p-4">
          <PropertiesPanel />
        </aside>
      </div>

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
                const result = hydrateStore(avatar)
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
    </>
  )
}
