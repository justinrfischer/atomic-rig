'use client'

import { useState } from 'react'

export interface StoreFilters {
  sort: 'newest' | 'popular' | 'price-asc' | 'price-desc' | 'rating'
  itemType: 'all' | 'bit' | 'collection'
  platforms: string[]
  minPrice?: number
  maxPrice?: number
  source: 'all' | 'ai-generated' | 'hand-crafted'
}

export const DEFAULT_FILTERS: StoreFilters = {
  sort: 'newest',
  itemType: 'all',
  platforms: [],
  source: 'all',
}

interface LibraryStoreFiltersProps {
  open: boolean
  filters: StoreFilters
  onChange: (filters: StoreFilters) => void
  onClose: () => void
}

export default function LibraryStoreFilters({ open, filters, onChange, onClose }: LibraryStoreFiltersProps) {
  const [local, setLocal] = useState<StoreFilters>(filters)

  const update = <K extends keyof StoreFilters>(key: K, value: StoreFilters[K]) => {
    setLocal(prev => ({ ...prev, [key]: value }))
  }

  const togglePlatform = (p: string) => {
    setLocal(prev => ({
      ...prev,
      platforms: prev.platforms.includes(p)
        ? prev.platforms.filter(x => x !== p)
        : [...prev.platforms, p],
    }))
  }

  const handleApply = () => {
    onChange(local)
    onClose()
  }

  const handleReset = () => {
    const reset = { ...DEFAULT_FILTERS }
    setLocal(reset)
    onChange(reset)
    onClose()
  }

  const activeCount = [
    local.sort !== 'newest',
    local.itemType !== 'all',
    local.platforms.length > 0,
    local.minPrice != null,
    local.maxPrice != null,
    local.source !== 'all',
  ].filter(Boolean).length

  return (
    <>
      {/* Backdrop */}
      {open && (
        <div
          className="absolute inset-0 z-10"
          onClick={onClose}
        />
      )}

      {/* Slide-in panel */}
      <div
        className="absolute inset-y-0 right-0 z-20 w-full flex flex-col bg-white/98 border-l border-blue-100 shadow-xl transition-transform duration-200"
        style={{ transform: open ? 'translateX(0)' : 'translateX(100%)' }}
      >
        {/* Header */}
        <div className="px-4 py-3 flex items-center justify-between border-b border-blue-100/60 flex-shrink-0">
          <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Filter Store</span>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-5">
          {/* Sort */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Sort</label>
            <select
              value={local.sort}
              onChange={e => update('sort', e.target.value as StoreFilters['sort'])}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:border-blue-400"
            >
              <option value="newest">Newest</option>
              <option value="popular">Most Popular</option>
              <option value="rating">Top Rated</option>
              <option value="price-asc">Price: Low → High</option>
              <option value="price-desc">Price: High → Low</option>
            </select>
          </div>

          {/* Type */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Type</label>
            <div className="flex gap-1 flex-wrap">
              {(['all', 'bit', 'collection'] as const).map(t => (
                <button
                  key={t}
                  onClick={() => update('itemType', t)}
                  className={`px-3 py-1.5 text-[10px] font-semibold rounded-full capitalize transition-all ${
                    local.itemType === t
                      ? 'bg-blue-100 text-blue-700 border border-blue-300'
                      : 'text-slate-500 border border-slate-200 hover:border-blue-200'
                  }`}
                >
                  {t === 'all' ? 'All' : t === 'bit' ? 'Bits' : 'Collections'}
                </button>
              ))}
            </div>
          </div>

          {/* Platform */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Platform</label>
            <div className="space-y-1.5">
              {[
                { id: 'vrchat-pc', label: 'VRChat PC' },
                { id: 'vrchat-quest', label: 'VRChat Quest' },
                { id: 'generic', label: 'Generic' },
              ].map(({ id, label }) => (
                <label key={id} className="flex items-center gap-2 cursor-pointer group">
                  <input
                    type="checkbox"
                    checked={local.platforms.includes(id)}
                    onChange={() => togglePlatform(id)}
                    className="rounded border-slate-300 text-blue-500 focus:ring-blue-400"
                  />
                  <span className="text-xs text-slate-600 group-hover:text-slate-800">{label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Price range */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Price (USD)</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                placeholder="Min"
                value={local.minPrice ?? ''}
                onChange={e => update('minPrice', e.target.value ? Number(e.target.value) : undefined)}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:border-blue-400"
              />
              <span className="text-slate-400 text-xs">–</span>
              <input
                type="number"
                min={0}
                placeholder="Max"
                value={local.maxPrice ?? ''}
                onChange={e => update('maxPrice', e.target.value ? Number(e.target.value) : undefined)}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:border-blue-400"
              />
            </div>
          </div>

          {/* Source */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Source</label>
            <div className="flex gap-1 flex-wrap">
              {(['all', 'hand-crafted', 'ai-generated'] as const).map(s => (
                <button
                  key={s}
                  onClick={() => update('source', s)}
                  className={`px-3 py-1.5 text-[10px] font-semibold rounded-full capitalize transition-all ${
                    local.source === s
                      ? 'bg-blue-100 text-blue-700 border border-blue-300'
                      : 'text-slate-500 border border-slate-200 hover:border-blue-200'
                  }`}
                >
                  {s === 'all' ? 'All' : s === 'hand-crafted' ? 'Hand-crafted' : 'AI-generated'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-4 py-3 border-t border-blue-100/60 flex-shrink-0 flex gap-2">
          <button
            onClick={handleReset}
            className="flex-1 py-2 text-xs text-slate-500 border border-slate-200 rounded-2xl hover:bg-slate-50 transition-colors"
          >
            {activeCount > 0 ? `Clear (${activeCount})` : 'Reset'}
          </button>
          <button
            onClick={handleApply}
            className="flex-1 py-2 text-xs font-semibold text-white bg-blue-500 rounded-2xl hover:bg-blue-600 transition-colors"
          >
            Apply
          </button>
        </div>
      </div>
    </>
  )
}
