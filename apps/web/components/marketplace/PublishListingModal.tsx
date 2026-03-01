'use client'

import { useState } from 'react'
import type { MarketplaceItemType, ListingSource } from '@/lib/types/marketplace'

interface PublishListingModalProps {
  /** The bit / collection / avatar id being listed */
  itemId: string
  itemType: MarketplaceItemType
  /** Pre-fill title from the item name */
  defaultTitle?: string
  onClose: () => void
  /** Called with new listing id on success */
  onPublished?: (listingId: string) => void
}

interface FormState {
  title: string
  description: string
  priceUsd: string
  tags: string          // comma-separated input
  source: ListingSource
  commercialUse: boolean
}

export default function PublishListingModal({
  itemId,
  itemType,
  defaultTitle = '',
  onClose,
  onPublished,
}: PublishListingModalProps) {
  const [form, setForm] = useState<FormState>({
    title: defaultTitle,
    description: '',
    priceUsd: '',
    tags: '',
    source: 'hand-crafted',
    commercialUse: true,
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const TYPE_LABELS: Record<MarketplaceItemType, string> = {
    bit: 'Individual Bit',
    collection: 'Bit Collection',
    avatar: 'Full Avatar',
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    const priceNum = parseFloat(form.priceUsd)
    if (isNaN(priceNum) || priceNum < 0) {
      setError('Enter a valid price (0 for free).')
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/marketplace/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemType,
          itemId,
          title: form.title.trim(),
          description: form.description.trim() || undefined,
          priceUsd: priceNum,
          tags: form.tags
            .split(',')
            .map(t => t.trim().toLowerCase())
            .filter(Boolean),
          source: form.source,
          commercialUse: form.commercialUse,
          previewImages: [],
          // platformStats populated server-side from the item's existing data
          platformStats: {},
          meshFingerprint: undefined,
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error ?? 'Failed to create listing. Please try again.')
        return
      }

      onPublished?.(data.listing?.id)
      onClose()
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    /* Backdrop */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Publish Listing</h2>
            <p className="text-xs text-slate-400 mt-0.5">{TYPE_LABELS[itemType]}</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {/* Title */}
          <div className="space-y-1.5">
            <label htmlFor="pub-title" className="text-sm font-medium text-slate-700">
              Title <span className="text-red-500">*</span>
            </label>
            <input
              id="pub-title"
              type="text"
              required
              minLength={3}
              maxLength={80}
              value={form.title}
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Fluffy Cat Ears — VRChat Ready"
              className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <label htmlFor="pub-desc" className="text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              id="pub-desc"
              rows={3}
              maxLength={1000}
              value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              placeholder="Describe your item, compatible avatars, rigging details…"
              className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
            />
          </div>

          {/* Price */}
          <div className="space-y-1.5">
            <label htmlFor="pub-price" className="text-sm font-medium text-slate-700">
              Price (USD) <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm">$</span>
              <input
                id="pub-price"
                type="number"
                required
                min="0"
                step="0.01"
                value={form.priceUsd}
                onChange={e => setForm(f => ({ ...f, priceUsd: e.target.value }))}
                placeholder="4.99"
                className="w-full border border-slate-200 rounded-xl pl-8 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            <p className="text-xs text-slate-400">Enter 0 to list for free.</p>
          </div>

          {/* Tags */}
          <div className="space-y-1.5">
            <label htmlFor="pub-tags" className="text-sm font-medium text-slate-700">
              Tags
            </label>
            <input
              id="pub-tags"
              type="text"
              value={form.tags}
              onChange={e => setForm(f => ({ ...f, tags: e.target.value }))}
              placeholder="cat, ears, fluffy, vrchat"
              className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            <p className="text-xs text-slate-400">Comma-separated.</p>
          </div>

          {/* Source */}
          <div className="space-y-1.5">
            <span className="text-sm font-medium text-slate-700">Source</span>
            <div className="flex gap-3">
              {(['hand-crafted', 'ai-generated'] as ListingSource[]).map(s => (
                <label key={s} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="source"
                    value={s}
                    checked={form.source === s}
                    onChange={() => setForm(f => ({ ...f, source: s }))}
                    className="text-blue-600 border-slate-300"
                  />
                  <span className="text-sm text-slate-700 capitalize">{s.replace('-', ' ')}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Commercial use */}
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={form.commercialUse}
              onChange={e => setForm(f => ({ ...f, commercialUse: e.target.checked }))}
              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <div>
              <span className="text-sm font-medium text-slate-700">Allow commercial use</span>
              <p className="text-xs text-slate-400">Buyers with a Dev subscription may use this in commercial projects.</p>
            </div>
          </label>

          {/* Review notice */}
          <div className="bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 text-xs text-amber-700">
            Your listing will be reviewed before going live (usually within 24 hours).
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 border border-slate-200 text-slate-600 hover:bg-slate-50 font-medium py-2.5 rounded-xl transition-colors text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold py-2.5 rounded-xl transition-colors text-sm"
            >
              {loading ? 'Submitting…' : 'Submit for Review'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
