'use client'

import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { useCallback, useState } from 'react'
import type { MarketplaceItemType, CompatiblePlatform, ListingSource } from '@/lib/types/marketplace'

const ITEM_TYPES: { value: MarketplaceItemType | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'collection', label: 'Collections' },
  { value: 'bit', label: 'Individual Bits' },
  { value: 'avatar', label: 'Full Avatars' },
]

const PLATFORMS: { value: CompatiblePlatform; label: string; detail: string }[] = [
  { value: 'vrchat-pc', label: 'Hi-Res', detail: 'Higher polygon budget (≤70k tris). Suitable for VRChat PC, high-end viewers, and desktop platforms.' },
  { value: 'vrchat-quest', label: 'Lo-Res', detail: 'Lower polygon budget (≤32k tris). Optimised for VRChat Quest, mobile, and low-end hardware.' },
  { value: 'generic', label: 'Generic', detail: 'Platform-agnostic. No specific polygon budget; compatible with any viewer.' },
]

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'popular', label: 'Most Popular' },
  { value: 'rating', label: 'Top Rated' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
]

function PlatformTooltip() {
  const [open, setOpen] = useState(false)
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label="Resolution info"
        onClick={() => setOpen(o => !o)}
        onBlur={() => setOpen(false)}
        className="w-4 h-4 rounded-full border border-slate-300 text-slate-400 hover:border-blue-400 hover:text-blue-500 text-[10px] font-bold flex items-center justify-center transition-colors"
      >
        ?
      </button>
      {open && (
        <div className="absolute left-5 top-0 z-50 w-56 bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs text-slate-600 space-y-2">
          <p className="font-semibold text-slate-700">Resolution tiers</p>
          <p><span className="font-medium text-slate-800">Hi-Res</span> — ≤70k triangles. Best for VRChat PC, desktop viewers, and high-end hardware.</p>
          <p><span className="font-medium text-slate-800">Lo-Res</span> — ≤32k triangles. Optimised for VRChat Quest, mobile, and performance-constrained devices.</p>
          <p><span className="font-medium text-slate-800">Generic</span> — No polygon budget restriction. Works anywhere.</p>
        </div>
      )}
    </span>
  )
}

export default function MarketplaceFilters() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const getParam = (key: string) => searchParams.get(key) ?? ''

  const updateParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString())
      if (value) {
        params.set(key, value)
      } else {
        params.delete(key)
      }
      params.delete('page') // Reset page on filter change
      router.push(`${pathname}?${params.toString()}`)
    },
    [router, pathname, searchParams]
  )

  const togglePlatform = useCallback(
    (platform: CompatiblePlatform) => {
      const params = new URLSearchParams(searchParams.toString())
      const current = params.getAll('platform')
      if (current.includes(platform)) {
        params.delete('platform')
        current.filter(p => p !== platform).forEach(p => params.append('platform', p))
      } else {
        params.append('platform', platform)
      }
      params.delete('page')
      router.push(`${pathname}?${params.toString()}`)
    },
    [router, pathname, searchParams]
  )

  const activePlatforms = searchParams.getAll('platform')
  const activeType = getParam('itemType')
  const activeSort = getParam('sort') || 'newest'
  const activeSource = getParam('source') as ListingSource | ''

  const hasFilters = activeType || activePlatforms.length > 0 || activeSource || getParam('minPrice') || getParam('maxPrice')

  return (
    <div className="space-y-5">
      {/* Sort */}
      <div>
        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Sort</label>
        <select
          value={activeSort}
          onChange={e => updateParam('sort', e.target.value)}
          className="w-full text-sm border border-slate-200 rounded-xl px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-300"
        >
          {SORT_OPTIONS.map(o => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>

      {/* Item type */}
      <div>
        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Type</label>
        <div className="flex flex-wrap gap-1.5">
          {ITEM_TYPES.map(t => (
            <button
              key={t.value}
              onClick={() => updateParam('itemType', t.value)}
              className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                activeType === t.value
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Platform */}
      <div>
        <div className="flex items-center gap-1.5 mb-2">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">Resolution</label>
          <PlatformTooltip />
        </div>
        <div className="space-y-1.5">
          {PLATFORMS.map(p => (
            <label key={p.value} className="flex items-center gap-2 cursor-pointer group" title={p.detail}>
              <input
                type="checkbox"
                checked={activePlatforms.includes(p.value)}
                onChange={() => togglePlatform(p.value)}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-400"
              />
              <span className="text-sm text-slate-600 group-hover:text-slate-900">{p.label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Price range */}
      <div>
        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Price</label>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm">$</span>
            <input
              type="number"
              min={0}
              placeholder="Min"
              defaultValue={getParam('minPrice')}
              onBlur={e => updateParam('minPrice', e.target.value)}
              className="w-full text-sm border border-slate-200 rounded-xl pl-6 pr-2 py-2 focus:outline-none focus:ring-2 focus:ring-blue-300"
            />
          </div>
          <span className="text-slate-400 text-sm">–</span>
          <div className="relative flex-1">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm">$</span>
            <input
              type="number"
              min={0}
              placeholder="Max"
              defaultValue={getParam('maxPrice')}
              onBlur={e => updateParam('maxPrice', e.target.value)}
              className="w-full text-sm border border-slate-200 rounded-xl pl-6 pr-2 py-2 focus:outline-none focus:ring-2 focus:ring-blue-300"
            />
          </div>
        </div>
      </div>

      {/* Source */}
      <div>
        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Source</label>
        <div className="flex gap-1.5">
          {[{ value: '', label: 'All' }, { value: 'hand-crafted', label: 'Hand-crafted' }, { value: 'ai-generated', label: 'AI Generated' }].map(s => (
            <button
              key={s.value}
              onClick={() => updateParam('source', s.value)}
              className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                activeSource === s.value
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Clear filters */}
      {hasFilters && (
        <button
          onClick={() => router.push(pathname)}
          className="w-full text-xs text-slate-500 hover:text-red-600 py-2 border border-slate-200 rounded-xl hover:border-red-200 transition-colors"
        >
          Clear all filters
        </button>
      )}
    </div>
  )
}
