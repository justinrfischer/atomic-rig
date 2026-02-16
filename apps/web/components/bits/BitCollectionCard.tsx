'use client'

import { type BitCollectionSummary } from '@/lib/bitCollectionSchema'

interface BitCollectionCardProps {
  collection: BitCollectionSummary
  onApply: (collection: BitCollectionSummary) => void
  onMirrorApply: (collection: BitCollectionSummary) => void
  onDelete: (collection: BitCollectionSummary) => void
  onEdit?: (collection: BitCollectionSummary) => void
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
  onEdit
}: BitCollectionCardProps) {
  const regionLabel = getBoneRegionLabel(collection.rootBone)
  const canMirror = collection.rootBone.startsWith('Left') || collection.rootBone.startsWith('Right')

  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden hover:border-blue-500/50 transition-all group">
      {/* Thumbnail / Preview */}
      <div className="aspect-video bg-gray-900 relative flex items-center justify-center">
        {collection.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={collection.thumbnail}
            alt={collection.name}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center text-gray-600">
            <svg className="w-8 h-8 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
            <span className="text-xs">{collection.bitCount} bits</span>
          </div>
        )}
        
        {/* Bit count badge */}
        <span className="absolute top-1.5 right-1.5 bg-blue-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
          {collection.bitCount}
        </span>
      </div>

      {/* Info */}
      <div className="p-2.5">
        <h4 className="text-sm font-medium text-white truncate" title={collection.name}>
          {collection.name}
        </h4>
        
        <div className="flex items-center gap-1.5 mt-1">
          <span className="text-[10px] bg-gray-700 text-gray-300 px-1.5 py-0.5 rounded">
            {regionLabel}
          </span>
          {collection.tags.slice(0, 2).map(tag => (
            <span key={tag} className="text-[10px] bg-gray-700/50 text-gray-400 px-1.5 py-0.5 rounded">
              {tag}
            </span>
          ))}
        </div>

        {/* Actions */}
        <div className="flex gap-1.5 mt-2">
          <button
            onClick={() => onApply(collection)}
            className="flex-1 px-2 py-1 text-[11px] bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
            title="Apply collection to avatar"
          >
            Apply
          </button>
          {canMirror && (
            <button
              onClick={() => onMirrorApply(collection)}
              className="px-2 py-1 text-[11px] bg-purple-600 text-white rounded hover:bg-purple-700 transition-colors"
              title={`Mirror to ${collection.rootBone.startsWith('Left') ? 'Right' : 'Left'} side`}
            >
              ↔
            </button>
          )}
          <button
            onClick={() => onDelete(collection)}
            className="px-2 py-1 text-[11px] bg-gray-700 text-gray-300 rounded hover:bg-red-600 hover:text-white transition-colors"
            title="Delete collection"
          >
            ×
          </button>
        </div>
      </div>
    </div>
  )
}
