'use client'

import { useState } from 'react'
import { toast } from 'sonner'

interface SaveCollectionModalProps {
  open: boolean
  onClose: () => void
  onSave: (name: string, description: string, tags: string[]) => Promise<void>
  /** Pre-filled name when saving from outliner context */
  defaultName?: string
  /** Number of bits being saved */
  bitCount?: number
}

/**
 * Modal dialog for saving a selection of bits as a named collection.
 */
export default function SaveCollectionModal({
  open,
  onClose,
  onSave,
  defaultName = '',
  bitCount
}: SaveCollectionModalProps) {
  const [name, setName] = useState(defaultName)
  const [description, setDescription] = useState('')
  const [tagInput, setTagInput] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  if (!open) return null

  const handleAddTag = () => {
    const trimmed = tagInput.trim().toLowerCase()
    if (trimmed && !tags.includes(trimmed) && tags.length < 10) {
      setTags([...tags, trimmed])
      setTagInput('')
    }
  }

  const handleTagKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleAddTag()
    }
  }

  const handleRemoveTag = (tag: string) => {
    setTags(tags.filter(t => t !== tag))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const trimmedName = name.trim()
    if (!trimmedName) {
      toast.error('Name is required')
      return
    }

    setSaving(true)
    try {
      await onSave(trimmedName, description.trim(), tags)
      // Reset form
      setName('')
      setDescription('')
      setTags([])
      setTagInput('')
      onClose()
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to save collection'
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-blue-950/20 backdrop-blur-sm z-40"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          className="glass-panel rounded-[2rem] w-full max-w-md shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-blue-100/40 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-800">
              Save Bit Collection
            </h2>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-700 transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {bitCount !== undefined && (
              <p className="text-xs text-slate-500">
                Saving {bitCount} bit{bitCount !== 1 ? 's' : ''} as a reusable collection.
              </p>
            )}

            {/* Name */}
            <div>
              <label className="block text-sm text-slate-600 mb-1">Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Claw Hand Assembly"
                className="w-full px-3 py-2 bg-white/60 border border-blue-200 text-slate-800 text-sm rounded-xl focus:border-blue-400 focus:outline-none"
                autoFocus
                maxLength={100}
              />
            </div>

            {/* Description */}
            <div>
              <label className="block text-sm text-slate-600 mb-1">Description</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional description of this collection..."
                rows={2}
                className="w-full px-3 py-2 bg-white/60 border border-blue-200 text-slate-800 text-sm rounded-xl focus:border-blue-400 focus:outline-none resize-none"
                maxLength={500}
              />
            </div>

            {/* Tags */}
            <div>
              <label className="block text-sm text-slate-600 mb-1">Tags</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={handleTagKeyDown}
                  placeholder="Add a tag..."
                  className="flex-1 px-3 py-2 bg-white/60 border border-blue-200 text-slate-800 text-sm rounded-xl focus:border-blue-400 focus:outline-none"
                  maxLength={30}
                />
                <button
                  type="button"
                  onClick={handleAddTag}
                  className="blue-glow-btn px-3 py-2 text-sm rounded-full"
                >
                  Add
                </button>
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {tags.map(tag => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-100/70 text-blue-700 text-xs rounded-full"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        className="text-blue-400 hover:text-blue-700"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Submit */}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !name.trim()}
                className="flex-1 blue-glow-btn px-3 py-2 text-sm rounded-full disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? 'Saving...' : 'Save Collection'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  )
}
