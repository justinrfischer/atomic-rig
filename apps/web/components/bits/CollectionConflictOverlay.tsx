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
        className="absolute inset-0 bg-blue-950/10 backdrop-blur-[2px] pointer-events-auto"
        onClick={onCancel}
      />

      {/* Overlay panel */}
      <div className="relative pointer-events-auto glass-panel rounded-[2rem] shadow-xl p-4 max-w-md w-full mx-4">
        {/* Header */}
        <div className="flex items-start gap-3 mb-3">
          <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0 mt-0.5">
            <svg className="w-4 h-4 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-medium text-slate-800">
              Bits conflict detected
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              &ldquo;{collectionName}&rdquo; has {conflictCount} bit{conflictCount !== 1 ? 's' : ''} on bones
              that already have bits attached.
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2 mb-3">
          <button
            onClick={() => onResolve('add', remember)}
            className="flex-1 blue-glow-btn px-3 py-2 text-sm rounded-full"
          >
            Add Alongside
          </button>
          <button
            onClick={() => onResolve('replace', remember)}
            className="flex-1 px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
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
            className="w-3.5 h-3.5 rounded border-blue-300 bg-white text-blue-600 focus:ring-blue-400 focus:ring-offset-0"
          />
          <span className="text-xs text-slate-500">Remember this choice</span>
        </label>
      </div>
    </div>
  )
}
