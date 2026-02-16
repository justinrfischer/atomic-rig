'use client'

import { useState } from 'react'

export type ConflictMode = 'add' | 'replace'

interface CollectionConflictOverlayProps {
  collectionName: string
  conflictCount: number
  onResolve: (mode: ConflictMode, remember: boolean) => void
  onCancel: () => void
}

/**
 * Non-modal transparent overlay that appears over the 3D viewport
 * when applying a collection would conflict with existing bits.
 */
export default function CollectionConflictOverlay({
  collectionName,
  conflictCount,
  onResolve,
  onCancel
}: CollectionConflictOverlayProps) {
  const [remember, setRemember] = useState(false)

  return (
    <div className="absolute inset-0 z-30 pointer-events-none flex items-end justify-center pb-8">
      {/* Semi-transparent backdrop - click to cancel */}
      <div
        className="absolute inset-0 bg-black/20 pointer-events-auto"
        onClick={onCancel}
      />

      {/* Overlay panel */}
      <div className="relative pointer-events-auto bg-gray-900/90 backdrop-blur-sm border border-gray-700 rounded-lg shadow-xl p-4 max-w-md w-full mx-4">
        {/* Header */}
        <div className="flex items-start gap-3 mb-3">
          <div className="w-8 h-8 rounded-full bg-yellow-600/20 flex items-center justify-center flex-shrink-0 mt-0.5">
            <svg className="w-4 h-4 text-yellow-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-medium text-white">
              Bits conflict detected
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              &ldquo;{collectionName}&rdquo; has {conflictCount} bit{conflictCount !== 1 ? 's' : ''} on bones
              that already have bits attached.
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2 mb-3">
          <button
            onClick={() => onResolve('add', remember)}
            className="flex-1 px-3 py-2 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 transition-colors"
          >
            Add Alongside
          </button>
          <button
            onClick={() => onResolve('replace', remember)}
            className="flex-1 px-3 py-2 bg-gray-700 text-white text-sm rounded hover:bg-gray-600 transition-colors"
          >
            Replace Existing
          </button>
        </div>

        {/* Remember checkbox */}
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            className="w-3.5 h-3.5 rounded border-gray-600 bg-gray-800 text-blue-600 focus:ring-blue-500 focus:ring-offset-0"
          />
          <span className="text-xs text-gray-400">Remember this choice</span>
        </label>
      </div>
    </div>
  )
}
