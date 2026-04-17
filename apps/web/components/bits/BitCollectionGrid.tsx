'use client'

import { type BitCollectionSummary } from '@/lib/bitCollectionSchema'
import BitCollectionCard from './BitCollectionCard'

interface BitCollectionGridProps {
  collections: BitCollectionSummary[]
  loading: boolean
  onApply: (collection: BitCollectionSummary) => void
  onMirrorApply: (collection: BitCollectionSummary) => void
  onDelete?: (collection: BitCollectionSummary) => void
  onEdit?: (collection: BitCollectionSummary) => void
  onSell?: (collection: BitCollectionSummary) => void
  searchQuery?: string
  /** When true, all cards in this grid are shown with Purchased badge and no edit/delete/sell */
  isPurchased?: boolean
  /** Set of collection IDs (schema UUIDs) that have an available update */
  staleCollectionIds?: Set<string>
  onAcceptUpdate?: (collection: BitCollectionSummary) => void
  onDismissUpdate?: (collection: BitCollectionSummary) => void
}

export default function BitCollectionGrid({
  collections,
  loading,
  onApply,
  onMirrorApply,
  onDelete,
  onEdit,
  onSell,
  searchQuery = '',
  isPurchased = false,
  staleCollectionIds,
  onAcceptUpdate,
  onDismissUpdate,
}: BitCollectionGridProps) {
  // Filter by search query 
  const filtered = searchQuery
    ? collections.filter(c =>
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.tags.some(t => t.toLowerCase().includes(searchQuery.toLowerCase())) ||
        c.rootBone.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : collections

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-slate-500 text-sm">Loading collections...</div>
      </div>
    )
  }

  if (filtered.length === 0) {
    return (
      <div className="text-center py-12 px-4">
        <svg className="w-12 h-12 mx-auto text-slate-300 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
        </svg>
        <p className="text-sm text-slate-500 mb-1">No bit collections yet</p>
        <p className="text-xs text-slate-400">
          Select bits on your avatar and save them as a collection to reuse across builds.
        </p>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      {filtered.map(collection => (
        <BitCollectionCard
          key={collection.id}
          collection={collection}
          onApply={onApply}
          onMirrorApply={onMirrorApply}
          onDelete={onDelete}
          onEdit={onEdit}
          onSell={onSell}
          isPurchased={isPurchased}
          hasUpdate={staleCollectionIds?.has(collection.collectionId)}
          onAcceptUpdate={onAcceptUpdate}
          onDismissUpdate={onDismissUpdate}
        />
      ))}
    </div>
  )
}
