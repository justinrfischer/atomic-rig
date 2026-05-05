'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { useAvatarStore } from '@/lib/avatarStore'
import { serializeAvatar } from '@/lib/avatarSerializer'
import { saveAvatarToCollection } from '@/lib/avatarCollection'
import { generateAvatarThumbnail } from '@/lib/thumbnailGenerator'
import { syncAvatarToCloud } from '@/lib/cloudSync'

/**
 * Reusable hook that encapsulates the save-to-collection flow.
 * Mirrors the logic in Navbar.tsx → executeSaveToCollection / handleSaveToCollection.
 * Does NOT handle the unpurchased-marketplace-bits gate — that gate lives in the Navbar
 * because it requires opening a modal. This hook is the "inner" save path.
 */
export function useSaveAvatar() {
  const [isSaving, setIsSaving] = useState(false)

  const avatarId = useAvatarStore((s) => s.avatarId)
  const avatarName = useAvatarStore((s) => s.avatarName)
  const placedBits = useAvatarStore((s) => s.placedBits)
  const avatarMetadata = useAvatarStore((s) => s.avatarMetadata)
  const createdDate = useAvatarStore((s) => s.createdDate)
  const markSaved = useAvatarStore((s) => s.markSaved)
  const isDirty = useAvatarStore((s) => s.isDirty)

  const handleSave = async () => {
    if (isSaving) return
    setIsSaving(true)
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
      const saveResult = saveAvatarToCollection(avatar)
      if (!saveResult.success) {
        throw new Error(saveResult.error ?? 'Failed to save avatar locally')
      }
      await syncAvatarToCloud(avatar)
      markSaved()
      toast.success('Avatar saved', { description: `${avatarName} saved to collection` })
    } catch (error) {
      console.error('Save error:', error)
      toast.error('Save failed', { description: error instanceof Error ? error.message : 'Unknown error' })
    } finally {
      setIsSaving(false)
    }
  }

  return { isSaving, isDirty, handleSave }
}
