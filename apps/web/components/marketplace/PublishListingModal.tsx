'use client'

import { useState, useEffect } from 'react'
import type { MarketplaceItemType, ListingSource } from '@/lib/types/marketplace'

interface PublishListingModalProps {
  /** The bit / collection / avatar id being listed. Leave empty to show an item picker first. */
  itemId?: string
  itemType?: MarketplaceItemType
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

interface PickerItem {
  id: string
  name: string
  thumbnailUrl?: string
}

export default function PublishListingModal({
  itemId: propItemId = '',
  itemType: propItemType,
  defaultTitle = '',
  onClose,
  onPublished,
}: PublishListingModalProps) {
  // When itemId is not pre-supplied, show a picker step first
  const needsPicker = !propItemId
  const [step, setStep] = useState<'pick-type' | 'pick-item' | 'form'>(needsPicker ? 'pick-type' : 'form')
  const [pickerType, setPickerType] = useState<'bit' | 'collection'>(
    propItemType === 'collection' ? 'collection' : 'bit'
  )
  const [pickerItems, setPickerItems] = useState<PickerItem[]>([])
  const [pickerLoading, setPickerLoading] = useState(false)
  const [pickedItem, setPickedItem] = useState<PickerItem | null>(null)

  // Resolved values — either from props or from picker selection
  const itemId = propItemId || pickedItem?.id || ''
  const itemType: MarketplaceItemType = propItemType || (pickerType === 'collection' ? 'collection' : 'bit')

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

  // Fetch items when user advances to the item picker
  useEffect(() => {
    if (step !== 'pick-item') return
    setPickerLoading(true)
    const url = pickerType === 'collection' ? '/api/bit-collections' : '/api/user-bits'
    fetch(url)
      .then(r => r.json())
      .then(data => {
        if (pickerType === 'collection') {
          setPickerItems((data.collections ?? data ?? []).map((c: any) => ({
            id: c.id,
            name: c.name,
            thumbnailUrl: c.thumbnailUrl ?? c.thumbnail_url,
          })))
        } else {
          setPickerItems((data.bits ?? data ?? []).map((b: any) => ({
            id: b.id,
            name: b.name,
            thumbnailUrl: b.thumbnailPath ?? b.thumbnailUrl ?? b.thumbnail_url,
          })))
        }
      })
      .catch(() => setPickerItems([]))
      .finally(() => setPickerLoading(false))
  }, [step, pickerType])

  const TYPE_LABELS: Record<MarketplaceItemType, string> = {
    bit: 'Individual Bit',
    collection: 'Bit Collection',
    avatar: 'Full Avatar',
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (!itemId) {
      setError('Please select an item to list.')
      return
    }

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
            <p className="text-xs text-slate-400 mt-0.5">
              {step === 'pick-type' && 'What would you like to sell?'}
              {step === 'pick-item' && `Select a ${pickerType === 'collection' ? 'collection' : 'bit'}`}
              {step === 'form' && TYPE_LABELS[itemType]}
            </p>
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

        {/* Step: pick type */}
        {step === 'pick-type' && (
          <div className="px-6 py-6 space-y-3">
            <p className="text-sm text-slate-500 mb-4">Choose the type of item you want to list on the marketplace.</p>
            {(['bit', 'collection'] as const).map(t => (
              <button
                key={t}
                onClick={() => { setPickerType(t); setStep('pick-item') }}
                className="w-full flex items-center gap-4 p-4 border border-slate-200 rounded-xl hover:border-blue-300 hover:bg-blue-50 transition-colors text-left group"
              >
                <div className="w-10 h-10 rounded-lg bg-slate-100 group-hover:bg-blue-100 flex items-center justify-center shrink-0 transition-colors">
                  {t === 'bit' ? (
                    <svg className="w-5 h-5 text-slate-500 group-hover:text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5 text-slate-500 group-hover:text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                    </svg>
                  )}
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-800">{t === 'bit' ? 'Individual Bit' : 'Bit Collection'}</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {t === 'bit' ? 'List a single uploaded bit part' : 'Bundle multiple bits as a set'}
                  </p>
                </div>
                <svg className="w-4 h-4 text-slate-300 group-hover:text-blue-400 ml-auto shrink-0 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            ))}
          </div>
        )}

        {/* Step: pick item */}
        {step === 'pick-item' && (
          <div className="px-6 py-5">
            <button
              onClick={() => setStep('pick-type')}
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 mb-4 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              Back
            </button>
            {pickerLoading && (
              <div className="flex items-center justify-center py-10 text-slate-400 text-sm">Loading…</div>
            )}
            {!pickerLoading && pickerItems.length === 0 && (
              <div className="text-center py-10">
                <p className="text-sm text-slate-500">No {pickerType === 'collection' ? 'collections' : 'bits'} found.</p>
                <p className="text-xs text-slate-400 mt-1">Upload some bits first, then come back to list them.</p>
              </div>
            )}
            {!pickerLoading && pickerItems.length > 0 && (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {pickerItems.map(item => (
                  <button
                    key={item.id}
                    onClick={() => {
                      setPickedItem(item)
                      setForm(f => ({ ...f, title: item.name }))
                      setStep('form')
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 border border-slate-200 rounded-xl hover:border-blue-300 hover:bg-blue-50 transition-colors text-left group"
                  >
                    <div className="w-9 h-9 rounded-lg bg-slate-100 shrink-0 overflow-hidden border border-slate-200">
                      {item.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.thumbnailUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-300">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                          </svg>
                        </div>
                      )}
                    </div>
                    <span className="text-sm font-medium text-slate-800 truncate flex-1">{item.name}</span>
                    <svg className="w-4 h-4 text-slate-300 group-hover:text-blue-400 shrink-0 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}


        {/* Step: form */}
        {step === 'form' && (
          <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
            {needsPicker && pickedItem && (
              <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">Listing:</span>
                  <span className="text-xs font-semibold text-slate-700 truncate max-w-[200px]">{pickedItem.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('pick-item')}
                  className="text-xs text-blue-500 hover:text-blue-700 transition-colors shrink-0"
                >
                  Change
                </button>
              </div>
            )}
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
        )}
      </div>
    </div>
  )
}
