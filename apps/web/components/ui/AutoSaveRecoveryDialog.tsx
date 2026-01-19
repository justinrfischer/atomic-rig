/**
 * AutoSaveRecoveryDialog - Prompt user to recover auto-saved work
 * 
 * Displays when auto-save is detected on app load
 */

'use client'

import { getAutoSaveAge } from '@/lib/autoSave'

interface AutoSaveRecoveryDialogProps {
  isOpen: boolean
  avatarName: string
  timestamp: string
  bitCount: number
  onRecover: () => void
  onDiscard: () => void
  onCancel: () => void
}

export function AutoSaveRecoveryDialog({
  isOpen,
  avatarName,
  timestamp,
  bitCount,
  onRecover,
  onDiscard,
  onCancel
}: AutoSaveRecoveryDialogProps) {
  if (!isOpen) return null
  
  const age = getAutoSaveAge(timestamp)
  
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-zinc-900 border border-zinc-700 rounded-lg shadow-2xl max-w-md w-full mx-4 p-6">
        {/* Header */}
        <div className="flex items-start gap-3 mb-4">
          <div className="flex-shrink-0 w-10 h-10 bg-blue-500/20 rounded-full flex items-center justify-center">
            <svg 
              className="w-5 h-5 text-blue-400" 
              fill="none" 
              stroke="currentColor" 
              viewBox="0 0 24 24"
            >
              <path 
                strokeLinecap="round" 
                strokeLinejoin="round" 
                strokeWidth={2} 
                d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" 
              />
            </svg>
          </div>
          <div className="flex-1">
            <h2 className="text-xl font-semibold text-white">
              Recover Auto-Saved Work?
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              We found unsaved changes from {age}
            </p>
          </div>
        </div>
        
        {/* Content */}
        <div className="bg-zinc-800/50 rounded-md p-4 mb-6 space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-zinc-400">Avatar:</span>
            <span className="text-white font-medium">{avatarName}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-zinc-400">Bits Placed:</span>
            <span className="text-white font-medium">{bitCount}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-zinc-400">Last Saved:</span>
            <span className="text-white font-medium">{age}</span>
          </div>
        </div>
        
        {/* Actions */}
        <div className="flex gap-3">
          <button
            onClick={onRecover}
            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2.5 rounded-md transition-colors"
          >
            Recover Work
          </button>
          <button
            onClick={onDiscard}
            className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-white font-medium px-4 py-2.5 rounded-md transition-colors"
          >
            Discard
          </button>
        </div>
        
        <button
          onClick={onCancel}
          className="w-full text-zinc-400 hover:text-white text-sm font-medium mt-3 py-1 transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
