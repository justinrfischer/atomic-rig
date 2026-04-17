'use client'

import { type BitCollectionSummary } from '@/lib/bitCollectionSchema'

interface BitCollectionCardProps {
  collection: BitCollectionSummary
  onApply: (collection: BitCollectionSummary) => void
  onMirrorApply: (collection: BitCollectionSummary) => void
  onDelete?: (collection: BitCollectionSummary) => void
  onEdit?: (collection: BitCollectionSummary) => void
  onSell?: (collection: BitCollectionSummary) => void
  /** When true, shows a Purchased badge and hides edit/delete/sell controls */
  isPurchased?: boolean
  /** When true, shows an "Update available" badge and Accept/Keep buttons */
  hasUpdate?: boolean
  onAcceptUpdate?: (collection: BitCollectionSummary) => void
  onDismissUpdate?: (collection: BitCollectionSummary) => void
}

/**
 * Format a root bone name for display
 * e.g., "LeftHand" → "Left Hand", "RightHandIndex1" → "Right Hand Index 1"
 */
function formatBoneName(boneName: string): string {
  return boneName
    .replace(/([A-Z])/g, ' $1')
    .replace(/(\d+)/g, ' $1')
    .trim()
}

/**
 * Get a region label from a root bone name
 */
function getBoneRegionLabel(rootBone: string): string {
  if (rootBone.includes('Hand')) return rootBone.startsWith('Left') ? 'Left Hand' : 'Right Hand'
  if (rootBone.includes('Foot')) return rootBone.startsWith('Left') ? 'Left Foot' : 'Right Foot'
  if (rootBone.includes('Arm') || rootBone.includes('ForeArm')) return rootBone.startsWith('Left') ? 'Left Arm' : 'Right Arm'
  if (rootBone.includes('Leg') || rootBone.includes('UpLeg')) return rootBone.startsWith('Left') ? 'Left Leg' : 'Right Leg'
  if (rootBone.includes('Shoulder')) return rootBone.startsWith('Left') ? 'Left Shoulder' : 'Right Shoulder'
  if (rootBone.includes('Head')) return 'Head'
  if (rootBone.includes('Spine') || rootBone.includes('Hips')) return 'Torso'
  return formatBoneName(rootBone)
}

export default function BitCollectionCard({
  collection,
  onApply,
  onMirrorApply,
  onDelete,
  onEdit,
  onSell,
  isPurchased = false,
  hasUpdate = false,
  onAcceptUpdate,
  onDismissUpdate,
}: BitCollectionCardProps) {
  const regionLabel = getBoneRegionLabel(collection.rootBone)
  const canMirror = collection.rootBone.startsWith('Left') || collection.rootBone.startsWith('Right')

  return (
    <div className="glass-pill rounded-[1.5rem] border border-blue-100/40 overflow-hidden hover:border-blue-400 transition-all group">
      {/* Thumbnail / Preview */}
      <div className="aspect-video bg-blue-50 relative flex items-center justify-center">
        {/* Purchased badge */}
        {isPurchased && (
          <div className="absolute top-1.5 left-1.5 z-10 bg-emerald-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full flex items-center gap-1">
            <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
            </svg>
            Purchased
          </div>
        )}
        {collection.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={collection.thumbnail}
            alt={collection.name}
            className="w-full h-full object-cover"
          />
        ) : collection.bitThumbnails && collection.bitThumbnails.length > 0 ? (
          // Mosaic of individual bit thumbnails — shown for older collections
          // that don't yet have a composite thumbnail saved.
          (() => {
            const n = collection.bitThumbnails.length
            const cols = Math.max(1, Math.ceil(Math.sqrt(n * (16 / 9))))
            return (
              <div className="w-full h-full bg-[#1e2235] flex flex-wrap content-start overflow-hidden">
                {collection.bitThumbnails.map((src, i) => (
                  <div
                    key={i}
                    className="bg-[#252a3a] flex items-center justify-center p-0.5 box-border"
                    style={{ width: `${100 / cols}%` }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" className="max-w-full max-h-full object-contain" />
                  </div>
                ))}
              </div>
            )
          })()
        ) : (
          <div className="flex flex-col items-center text-slate-300">
            <svg className="w-8 h-8 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
            <span className="text-xs">{collection.bitCount} bits</span>
          </div>
        )}
        
        {/* Bit count badge */}
        <span className="absolute top-1.5 right-1.5 bg-blue-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
          {collection.bitCount}
        </span>

        {/* Update available badge */}
        {hasUpdate && (
          <div className="absolute bottom-1.5 left-1.5 z-10 bg-amber-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full flex items-center gap-1">
            <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Update
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-2.5">
        <h4 className="text-sm font-medium text-slate-800 truncate" title={collection.name}>
          {collection.name}
        </h4>
        
        <div className="flex items-center gap-1.5 mt-1">
          <span className="text-[10px] bg-blue-100/70 text-blue-700 px-1.5 py-0.5 rounded-full">
            {regionLabel}
          </span>
          {collection.tags.slice(0, 2).map(tag => (
            <span key={tag} className="text-[10px] bg-blue-50 text-slate-500 px-1.5 py-0.5 rounded-full">
              {tag}
            </span>
          ))}
        </div>

        {/* Actions */}
        <div className="flex gap-1.5 mt-2">
          {hasUpdate && onAcceptUpdate && (
            <button
              onClick={() => onAcceptUpdate(collection)}
              className="flex-1 px-2 py-1 text-[11px] bg-amber-500 text-white rounded-full hover:bg-amber-600 transition-colors font-medium"
              title="Replace your applied bits with the updated collection"
            >
              Accept update
            </button>
          )}
          {hasUpdate && onDismissUpdate && (
            <button
              onClick={() => onDismissUpdate(collection)}
              className="px-2 py-1 text-[11px] bg-slate-100 text-slate-500 border border-slate-200 rounded-full hover:bg-slate-200 transition-colors"
              title="Keep your current version"
            >
              Keep
            </button>
          )}
          {!hasUpdate && (
          <button
            onClick={() => onApply(collection)}
            className="flex-1 px-2 py-1 text-[11px] blue-glow-btn rounded-full transition-colors"
            title="Apply collection to avatar"
          >
            Apply
          </button>
          )}
          {!hasUpdate && canMirror && (
            <button
              onClick={() => onMirrorApply(collection)}
              className="px-2 py-1 text-[11px] bg-blue-50 text-blue-600 border border-blue-200 rounded-full hover:bg-blue-100 transition-colors"
              title={`Mirror to ${collection.rootBone.startsWith('Left') ? 'Right' : 'Left'} side`}
            >
              ↔
            </button>
          )}
          {!hasUpdate && !isPurchased && onSell && (
            <button
              onClick={() => onSell(collection)}
              className="px-2 py-1 text-[11px] bg-emerald-50 text-emerald-600 border border-emerald-200 rounded-full hover:bg-emerald-100 transition-colors"
              title="List this collection for sale"
            >
              $
            </button>
          )}
          {!hasUpdate && !isPurchased && onDelete && (
            <button
              onClick={() => onDelete(collection)}
              className="px-2 py-1 text-[11px] bg-red-50 text-red-500 border border-red-100 rounded-full hover:bg-red-100 transition-colors"
              title="Delete collection"
            >
              ×
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
