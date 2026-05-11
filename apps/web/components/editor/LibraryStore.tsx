'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAvatarStore } from '@/lib/avatarStore'
import LibraryStoreFilters, { StoreFilters, DEFAULT_FILTERS } from './LibraryStoreFilters'
import type { MarketplaceListingCard, MarketplaceListing } from '@/lib/types/marketplace'
import type { BitDefinition } from '@/lib/bitCatalog'
import { toast } from 'sonner'
import { BODY_REGIONS } from '@/lib/constants/bodyRegions'
import { applyCollectionData } from '@/lib/bitCollectionManager'

interface LibraryStoreProps {
  /** Called when a new trial bit is fetched and ready to be placed — registers it in the catalog */
  onRegisterBit: (bit: BitDefinition) => void
}

export default function LibraryStore({ onRegisterBit }: LibraryStoreProps) {
  const [search, setSearch] = useState('')
  const [bodyRegion, setBodyRegion] = useState('')
  const [filters, setFilters] = useState<StoreFilters>(DEFAULT_FILTERS)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [listings, setListings] = useState<MarketplaceListingCard[]>([])
  const [loading, setLoading] = useState(false)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [addingId, setAddingId] = useState<string | null>(null)

  const selectBitForPlacementFromStore = useAvatarStore(s => s.selectBitForPlacementFromStore)
  const selectedBitId = useAvatarStore(s => s.selectedBitId)

  // ── Fetch listings ─────────────────────────────────────────────────────────

  const fetchListings = useCallback(async (opts: {
    search: string
    bodyRegion: string
    filters: StoreFilters
    page: number
    replace: boolean
  }) => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      params.set('limit', '24')
      params.set('page', String(opts.page))

      if (opts.search) params.set('q', opts.search)
      if (opts.bodyRegion) params.set('tags', opts.bodyRegion)
      if (opts.filters.itemType !== 'all') params.set('itemType', opts.filters.itemType)
      if (opts.filters.platforms.length > 0) params.set('platform', opts.filters.platforms[0])
      if (opts.filters.minPrice != null) params.set('minPrice', String(opts.filters.minPrice))
      if (opts.filters.maxPrice != null) params.set('maxPrice', String(opts.filters.maxPrice))
      if (opts.filters.source !== 'all') params.set('source', opts.filters.source)
      params.set('sort', opts.filters.sort)

      const res = await fetch(`/api/marketplace/browse?${params.toString()}`)
      if (!res.ok) throw new Error('Failed to fetch store listings')

      const data = await res.json()
      const items: MarketplaceListingCard[] = (data.listings ?? []).map((l: any) => ({
        id: l.id,
        itemType: l.item_type ?? l.itemType,
        creatorId: l.creator_id ?? l.creatorId,
        creatorName: l.creator_name ?? l.creatorName,
        title: l.title,
        priceUsd: Number(l.price_usd ?? l.priceUsd ?? 0),
        previewImages: l.preview_images ?? l.previewImages ?? [],
        tags: l.tags ?? [],
        source: l.source,
        commercialUse: l.commercial_use ?? l.commercialUse ?? false,
        compatiblePlatforms: l.compatible_platforms ?? l.compatiblePlatforms ?? [],
        purchaseCount: l.purchase_count ?? l.purchaseCount ?? 0,
        averageRating: l.average_rating ?? l.averageRating,
        reviewCount: l.review_count ?? l.reviewCount ?? 0,
        createdAt: l.created_at ?? l.createdAt,
        collectionId: l.item_type === 'collection' || l.itemType === 'collection'
          ? (l.bit_ids?.[0] ?? l.bitIds?.[0] ?? undefined)
          : undefined,
      }))

      setListings(prev => opts.replace ? items : [...prev, ...items])
      setHasMore(data.hasMore ?? data.has_more ?? items.length === 24)
    } catch (err) {
      toast.error('Could not load items', { description: 'Check your connection and try again.' })
    } finally {
      setLoading(false)
    }
  }, [])

  // Initial load + re-fetch on search/category/filter changes
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      setPage(1)
      fetchListings({ search, bodyRegion, filters, page: 1, replace: true })
    }, 300)
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
  }, [search, bodyRegion, filters, fetchListings])

  const loadMore = () => {
    const next = page + 1
    setPage(next)
    fetchListings({ search, bodyRegion, filters, page: next, replace: false })
  }

  // ── Add to Avatar ──────────────────────────────────────────────────────────

  const handleAddToAvatar = async (listing: MarketplaceListingCard, prefetchedFull?: MarketplaceListing) => {
    setAddingId(listing.id)
    try {
      const full: MarketplaceListing = prefetchedFull ?? await (async () => {
        const res = await fetch(`/api/marketplace/listings/${listing.id}`)
        if (!res.ok) throw new Error('Could not load listing data')
        const { listing: l } = await res.json()
        return l
      })()

      if (listing.itemType === 'collection') {
        if (!full.collectionData) {
          toast.error('Collection data unavailable', { description: 'This listing cannot be previewed yet.' })
          return
        }
        applyCollectionData(full.collectionData, 'add', undefined, full.bitIds?.[0])
        toast.success(`"${listing.title}" applied`, {
          description: 'Collection bits placed on skeleton.',
        })
        return
      }

      // Resolve model path — prefer generic, then first available
      const modelUrls: Record<string, string> = full.modelUrls ?? (full as any).model_urls ?? {}
      const modelPath = modelUrls['generic'] ?? Object.values(modelUrls)[0] ?? ''
      if (!modelPath) {
        toast.error('No 3D model available', { description: 'This listing does not have a previewable model yet.' })
        return
      }

      // Construct a synthetic BitDefinition for this marketplace listing
      const syntheticId = `mkt-trial-${listing.id}`
      const bit: BitDefinition = {
        id: syntheticId,
        name: listing.title,
        modelPath,
        category: listing.tags?.[0] ?? 'details',
        attachmentType: 'any',
        description: `From marketplace · $${listing.priceUsd.toFixed(2)}`,
        thumbnailPath: listing.previewImages?.[0],
        isCustom: true,
        source: 'marketplace',
      }

      // Register bit in the catalog so TransformableBit can load it
      onRegisterBit(bit)

      // Set marketplace context and start placement mode
      selectBitForPlacementFromStore(syntheticId, {
        itemId: listing.id,
        title: listing.title,
        priceUsd: listing.priceUsd,
        previewImage: listing.previewImages?.[0],
      })

      toast.success(`"${listing.title}" ready to place`, {
        description: 'Click a joint on the skeleton to attach it.',
      })
    } catch (err) {
      toast.error('Failed to load listing', { description: err instanceof Error ? err.message : 'Unknown error' })
    } finally {
      setAddingId(null)
    }
  }

  // Listen for marketplace preview events dispatched by EditorContent when
  // the editor is opened via ?previewListing=<id>
  useEffect(() => {
    const handler = (e: Event) => {
      const { listing } = (e as CustomEvent).detail as { listing: MarketplaceListing }
      if (!listing) return
      const card: MarketplaceListingCard = {
        id: listing.id,
        itemType: listing.itemType,
        creatorId: listing.creatorId,
        title: listing.title,
        priceUsd: listing.priceUsd,
        previewImages: listing.previewImages,
        tags: listing.tags,
        source: listing.source,
        commercialUse: listing.commercialUse,
        compatiblePlatforms: listing.compatiblePlatforms,
        purchaseCount: listing.purchaseCount,
        reviewCount: listing.reviewCount,
        createdAt: listing.createdAt,
        collectionId: listing.bitIds?.[0],
      }
      handleAddToAvatar(card, listing)
    }
    window.addEventListener('marketplacePreviewListing', handler)
    return () => window.removeEventListener('marketplacePreviewListing', handler)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Active filter count ────────────────────────────────────────────────────

  const activeFilterCount = [
    filters.sort !== 'newest',
    filters.itemType !== 'all',
    filters.platforms.length > 0,
    filters.minPrice != null,
    filters.maxPrice != null,
    filters.source !== 'all',
  ].filter(Boolean).length

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full overflow-hidden relative">
      {/* Search + filter row */}
      <div className="px-5 pt-1 pb-2 flex-shrink-0 flex gap-2 items-center">
        <div className="relative flex-1">
          <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Search store..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-2 bg-white/60 text-slate-700 text-xs rounded-xl border border-blue-200 focus:border-blue-400 focus:outline-none"
          />
        </div>
        <button
          onClick={() => setFiltersOpen(true)}
          className={`relative flex-shrink-0 p-2 rounded-xl border transition-all ${
            activeFilterCount > 0
              ? 'border-blue-300 bg-blue-50 text-blue-600'
              : 'border-slate-200 text-slate-500 hover:border-blue-200 hover:text-slate-700'
          }`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2a1 1 0 01-.293.707L13 13.414V19a1 1 0 01-.553.894l-4 2A1 1 0 017 21v-7.586L3.293 6.707A1 1 0 013 6V4z" />
          </svg>
          {activeFilterCount > 0 && (
            <span className="absolute -top-1 -right-1 w-4 h-4 bg-blue-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* Body region pills */}
      <div className="flex overflow-x-auto px-5 gap-1 pb-2 flex-shrink-0" style={{ scrollbarWidth: 'none' }}>
        {BODY_REGIONS.map(region => (
          <button
            key={region.id}
            onClick={() => setBodyRegion(region.id)}
            className={`px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded-full whitespace-nowrap transition-all flex-shrink-0 ${
              bodyRegion === region.id
                ? 'bg-blue-100/80 text-blue-700 border border-blue-200'
                : 'text-slate-400 hover:text-slate-600 border border-transparent hover:border-blue-100'
            }`}
          >
            {region.label}
          </button>
        ))}
      </div>

      {/* Listings grid */}
      <div className="flex-1 overflow-y-auto px-5 pb-4">
        {loading && listings.length === 0 ? (
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="aspect-square rounded-[28px] bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : listings.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-xs text-slate-400">No items found</p>
            <p className="text-[10px] text-slate-300 mt-1">Try a different search or category</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              {listings.map(listing => (
                <StoreListingCard
                  key={listing.id}
                  listing={listing}
                  isAdding={addingId === listing.id}
                  isSelected={selectedBitId === `mkt-trial-${listing.id}`}
                  onAddToAvatar={() => handleAddToAvatar(listing)}
                />
              ))}
            </div>

            {hasMore && (
              <button
                onClick={loadMore}
                disabled={loading}
                className="mt-4 w-full py-2.5 text-xs text-slate-500 border border-slate-200 rounded-2xl hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                {loading ? 'Loading…' : 'Load more'}
              </button>
            )}
          </>
        )}
      </div>

      {/* Slide-in filters */}
      <LibraryStoreFilters
        open={filtersOpen}
        filters={filters}
        onChange={f => { setFilters(f); setPage(1) }}
        onClose={() => setFiltersOpen(false)}
      />

      {/* Placement banner */}
      {selectedBitId?.startsWith('mkt-trial-') && (
        <div className="px-5 py-3 border-t border-blue-100/50 flex-shrink-0">
          <p className="text-[11px] text-blue-600 text-center font-semibold mb-2">Click a joint to place bit</p>
          <button
            onClick={() => useAvatarStore.getState().cancelPlacement()}
            className="w-full py-2 text-xs text-slate-500 rounded-2xl border border-slate-200 hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  )
}

// ── StoreListingCard ─────────────────────────────────────────────────────────

interface StoreListingCardProps {
  listing: MarketplaceListingCard
  isAdding: boolean
  isSelected: boolean
  onAddToAvatar: () => void
}

const ITEM_TYPE_CONFIG: Record<string, { icon: string; gradient: string }> = {
  bit:        { icon: '🔩', gradient: 'linear-gradient(135deg,#f6f7ff 0%,#f0f2fe 100%)' },
  collection: { icon: '📦', gradient: 'linear-gradient(135deg,#fffdf5 0%,#fffbeb 100%)' },
  avatar:     { icon: '🤖', gradient: 'linear-gradient(135deg,#f5fdf9 0%,#f0fdf6 100%)' },
}

function StoreListingCard({ listing, isAdding, isSelected, onAddToAvatar }: StoreListingCardProps) {
  const thumb = listing.previewImages?.[0]
  const isFree = listing.priceUsd === 0
  const typeConfig = ITEM_TYPE_CONFIG[listing.itemType] ?? ITEM_TYPE_CONFIG['bit']

  return (
    <div
      className={`group rounded-[22px] overflow-hidden border transition-all flex flex-col ${
        isSelected
          ? 'ring-2 ring-blue-400 border-blue-300'
          : 'border-slate-200/60 hover:border-blue-200'
      }`}
      style={{ background: 'rgba(248,250,252,0.8)' }}
    >
      {/* Thumbnail */}
      <div className="aspect-square bg-slate-100 relative overflow-hidden flex-shrink-0">
        {thumb ? (
          <img src={thumb} alt={listing.title} className="w-full h-full object-cover" />
        ) : (
          <div
            className="w-full h-full flex flex-col items-center justify-center gap-1"
            style={{ background: typeConfig.gradient }}
          >
            <span className="text-3xl">{typeConfig.icon}</span>
            <span className="text-[9px] font-medium uppercase tracking-widest text-slate-400/70 px-2 text-center leading-tight line-clamp-2">
              {listing.title}
            </span>
          </div>
        )}
        {/* Type badge */}
        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded-full bg-black/40 text-white backdrop-blur-sm">
          {listing.itemType}
        </span>
        {/* AI badge */}
        {listing.source === 'ai-generated' && (
          <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 text-[9px] font-bold rounded-full bg-violet-500/80 text-white backdrop-blur-sm">
            AI
          </span>
        )}
      </div>

      {/* Info */}
      <div className="px-2 pt-1.5 pb-2 flex flex-col gap-1.5 flex-1">
        <p className="text-[10px] font-semibold text-slate-700 leading-tight line-clamp-2">{listing.title}</p>
        
        <div className="flex items-center justify-between mt-auto">
          <span className={`text-[10px] font-bold ${isFree ? 'text-emerald-600' : 'text-slate-700'}`}>
            {isFree ? 'Free' : `$${listing.priceUsd.toFixed(2)}`}
          </span>
          {listing.averageRating != null && (
            <span className="text-[9px] text-amber-500 font-semibold">★ {listing.averageRating.toFixed(1)}</span>
          )}
        </div>

        <button
          onClick={onAddToAvatar}
          disabled={isAdding}
          className="w-full py-1.5 text-[10px] font-semibold rounded-xl border border-blue-200 text-blue-600 hover:bg-blue-50 disabled:opacity-50 transition-colors"
        >
          {isAdding ? '…' : 'Add to Avatar'}
        </button>
      </div>
    </div>
  )
}
