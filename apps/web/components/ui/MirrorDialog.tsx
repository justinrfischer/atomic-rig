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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-blue-950/20 backdrop-blur-sm" onClick={onClose}>
      <div 
        className="glass-panel rounded-[2rem] p-6 w-96 mx-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-bold mb-4 text-slate-800">Mirror Bits</h2>
        
        {!hasBits ? (
          <p className="text-slate-500 mb-4">No bits to mirror. Place some bits first.</p>
        ) : (
          <>
            {/* Scope Selection */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-slate-600 mb-2">Scope</label>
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
                  <span className={hasSelection ? 'text-slate-700' : 'text-slate-400'}>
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
                  <span className="text-slate-700">All bits ({placedBits.length})</span>
                </label>
              </div>
            </div>
            
            {/* Direction Selection */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-slate-600 mb-2">Direction</label>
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
                  <span className="text-slate-700">Left → Right</span>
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
                  <span className="text-slate-700">Right → Left</span>
                </label>
              </div>
            </div>
            
            {/* Mode Selection */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-slate-600 mb-2">Mode</label>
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
                  <span className="text-slate-700">Move to opposite side</span>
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
                  <span className="text-slate-700">Duplicate to opposite side</span>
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
                  <span className="text-slate-700 text-sm">Only mirror bits with Left/Right counterparts</span>
                </label>
              </div>
            )}
            
            {/* Action Buttons */}
            <div className="flex gap-3">
              <button
                onClick={handleMirror}
                disabled={scope === 'selection' && !hasSelection}
                className="flex-1 blue-glow-btn px-4 py-2 rounded-full text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {mode === 'duplicate' ? 'Duplicate & Mirror' : 'Mirror'}
              </button>
              <button
                onClick={onClose}
                className="flex-1 px-4 py-2 rounded-full text-sm text-slate-600 hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
            </div>
          </>
        )}
        
        {hasBits && (
          <p className="mt-4 text-xs text-slate-400">
            Tip: {mode === 'duplicate' ? 'Creates copies of bits on the opposite side' : 'Moves bits across the center line and swaps Left/Right bones'}
          </p>
        )}
      </div>
    </div>
  )
}
