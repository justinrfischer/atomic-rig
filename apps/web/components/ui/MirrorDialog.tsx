'use client'

import { useState } from 'react'
import { useAvatarStore } from '@/lib/avatarStore'

interface MirrorDialogProps {
  isOpen: boolean
  onClose: () => void
}

export default function MirrorDialog({ isOpen, onClose }: MirrorDialogProps) {
  const { selectedInstanceId, mirrorBit, mirrorAllBits, placedBits } = useAvatarStore()
  const [scope, setScope] = useState<'selection' | 'all'>('selection')
  const [direction, setDirection] = useState<'leftToRight' | 'rightToLeft'>('leftToRight')
  const [mode, setMode] = useState<'move' | 'duplicate'>('move')
  const [onlyExisting, setOnlyExisting] = useState(false)
  
  if (!isOpen) return null
  
  const hasSelection = selectedInstanceId !== null
  const hasBits = placedBits.length > 0
  
  const handleMirror = () => {
    if (scope === 'selection' && selectedInstanceId) {
      mirrorBit(selectedInstanceId, direction, mode === 'duplicate')
    } else if (scope === 'all') {
      mirrorAllBits(direction, mode === 'duplicate', onlyExisting)
    }
    onClose()
  }
  
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div 
        className="bg-zinc-900 border border-zinc-700 rounded-lg p-6 w-96 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-bold mb-4 text-white">Mirror Bits</h2>
        
        {!hasBits ? (
          <p className="text-zinc-400 mb-4">No bits to mirror. Place some bits first.</p>
        ) : (
          <>
            {/* Scope Selection */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-zinc-300 mb-2">Scope</label>
              <div className="space-y-2">
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="radio"
                    name="scope"
                    value="selection"
                    checked={scope === 'selection'}
                    onChange={() => setScope('selection')}
                    disabled={!hasSelection}
                    className="text-blue-500"
                  />
                  <span className={hasSelection ? 'text-white' : 'text-zinc-500'}>
                    Selected bit only {!hasSelection && '(no selection)'}
                  </span>
                </label>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="radio"
                    name="scope"
                    value="all"
                    checked={scope === 'all'}
                    onChange={() => setScope('all')}
                    className="text-blue-500"
                  />
                  <span className="text-white">All bits ({placedBits.length})</span>
                </label>
              </div>
            </div>
            
            {/* Direction Selection */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-zinc-300 mb-2">Direction</label>
              <div className="space-y-2">
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="radio"
                    name="direction"
                    value="leftToRight"
                    checked={direction === 'leftToRight'}
                    onChange={() => setDirection('leftToRight')}
                    className="text-blue-500"
                  />
                  <span className="text-white">Left → Right</span>
                </label>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="radio"
                    name="direction"
                    value="rightToLeft"
                    checked={direction === 'rightToLeft'}
                    onChange={() => setDirection('rightToLeft')}
                    className="text-blue-500"
                  />
                  <span className="text-white">Right → Left</span>
                </label>
              </div>
            </div>
            
            {/* Mode Selection */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-zinc-300 mb-2">Mode</label>
              <div className="space-y-2">
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="radio"
                    name="mode"
                    value="move"
                    checked={mode === 'move'}
                    onChange={() => setMode('move')}
                    className="text-blue-500"
                  />
                  <span className="text-white">Move to opposite side</span>
                </label>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="radio"
                    name="mode"
                    value="duplicate"
                    checked={mode === 'duplicate'}
                    onChange={() => setMode('duplicate')}
                    className="text-blue-500"
                  />
                  <span className="text-white">Duplicate to opposite side</span>
                </label>
              </div>
            </div>
            
            {/* Only Existing Checkbox (only for "all" scope) */}
            {scope === 'all' && (
              <div className="mb-6">
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyExisting}
                    onChange={(e) => setOnlyExisting(e.target.checked)}
                    className="text-blue-500"
                  />
                  <span className="text-white text-sm">Only mirror bits with Left/Right counterparts</span>
                </label>
              </div>
            )}
            
            {/* Action Buttons */}
            <div className="flex gap-3">
              <button
                onClick={handleMirror}
                disabled={scope === 'selection' && !hasSelection}
                className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-zinc-700 disabled:text-zinc-500 text-white rounded font-medium transition-colors"
              >
                {mode === 'duplicate' ? 'Duplicate & Mirror' : 'Mirror'}
              </button>
              <button
                onClick={onClose}
                className="flex-1 px-4 py-2 bg-zinc-700 hover:bg-zinc-600 text-white rounded font-medium transition-colors"
              >
                Cancel
              </button>
            </div>
          </>
        )}
        
        {hasBits && (
          <p className="mt-4 text-xs text-zinc-500">
            Tip: {mode === 'duplicate' ? 'Creates copies of bits on the opposite side' : 'Moves bits across the center line and swaps Left/Right bones'}
          </p>
        )}
      </div>
    </div>
  )
}
