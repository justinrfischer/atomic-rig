'use client'

import { useState, useEffect } from 'react'
import { getAllMaterials, getMaterialsByCategory } from '@/lib/materials'
import { useAvatarStore } from '@/lib/avatarStore'
import { getBit } from '@/lib/bitCatalog'
import { getBone } from '@/lib/skeleton'
import * as AnimationManager from '@/lib/animationManager'

export default function PropertiesPanel() {
  const { 
    placedBits, 
    selectedInstanceId, 
    selectInstance,
    updateBitMaterial,
    removeBit,
    avatarName,
    setAvatarName
  } = useAvatarStore()
  
  const selectedInstance = placedBits.find(bit => bit.id === selectedInstanceId)
  const materials = getAllMaterials()
  
  // Animation state
  const [currentAnimation, setCurrentAnimation] = useState<string | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0)
  const [availableAnimations, setAvailableAnimations] = useState<string[]>([])
  
  // Update animation state on user interaction or mount
  const refreshAnimationState = () => {
    setAvailableAnimations(AnimationManager.getAvailableAnimations())
    setCurrentAnimation(AnimationManager.getCurrentAnimation())
    setIsPlaying(AnimationManager.isPlaying())
    setPlaybackSpeed(AnimationManager.getPlaybackSpeed())
  }
  
  // Initial load
  useEffect(() => {
    refreshAnimationState()
  }, [])
  
  const handleMaterialChange = (instanceId: string, materialId: string) => {
    updateBitMaterial(instanceId, materialId)
  }
  
  const handleRemoveBit = (instanceId: string) => {
    if (confirm('Remove this bit from the avatar?')) {
      removeBit(instanceId)
    }
  }
  
  const handleAnimationChange = (animName: string) => {
    AnimationManager.playAnimation(animName)
    refreshAnimationState()
  }
  
  const handlePlayPause = () => {
    if (isPlaying) {
      AnimationManager.pauseAnimation()
    } else {
      AnimationManager.resumeAnimation()
    }
    refreshAnimationState()
  }
  
  const handleSpeedChange = (speed: number) => {
    AnimationManager.setPlaybackSpeed(speed)
    setPlaybackSpeed(speed)
  }
  
  // Refresh state when panel becomes visible (user might interact with it after animations load)
  const handlePanelFocus = () => {
    refreshAnimationState()
  }
  
  return (
    <aside className="w-64 bg-gray-900 border-l border-gray-800 flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-gray-800">
        <h2 className="text-lg font-semibold text-white">Properties</h2>
      </div>
      
      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4" onMouseEnter={handlePanelFocus}>
        
        {/* Animation Controls Section - Always show */}
        <div className="mb-6 space-y-3 pb-6 border-b border-gray-800">
          <h3 className="text-sm font-semibold text-gray-400 uppercase">Animation</h3>
          
          {availableAnimations.length === 0 ? (
            <div className="text-center text-gray-500 py-2">
              <p className="text-xs">No animations loaded</p>
              <p className="text-xs mt-1">Skeleton has no embedded animations</p>
            </div>
          ) : (
            <>
              {/* Animation Selector */}
              <div className="space-y-2">
                <label className="text-xs text-gray-500">Select Animation</label>
                <select
                  value={currentAnimation || ''}
                  onChange={(e) => handleAnimationChange(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-800 text-white text-sm rounded border border-gray-700 focus:border-blue-500 focus:outline-none"
                >
                  {availableAnimations.map(anim => (
                    <option key={anim} value={anim}>{anim}</option>
                  ))}
                </select>
              </div>
              
              {/* Play/Pause Button */}
              <button
                onClick={handlePlayPause}
                className={`w-full px-4 py-2 rounded font-medium text-sm transition-colors ${
                  isPlaying 
                    ? 'bg-blue-600 hover:bg-blue-700 text-white' 
                    : 'bg-gray-700 hover:bg-gray-600 text-gray-200'
                }`}
              >
                {isPlaying ? '⏸ Pause' : '▶ Play'}
              </button>
              
              {/* Speed Control */}
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs text-gray-500">Playback Speed</label>
                  <span className="text-xs text-gray-400">{playbackSpeed.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="2.0"
                  step="0.1"
                  value={playbackSpeed}
                  onChange={(e) => handleSpeedChange(parseFloat(e.target.value))}
                  className="w-full"
                />
                <div className="flex justify-between text-xs text-gray-600">
                  <span>0.5x</span>
                  <span>1.0x</span>
                  <span>2.0x</span>
                </div>
              </div>
            </>
          )}
        </div>
        
        {/* Loaded Bits Section */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-400 uppercase">Loaded Bits</h3>
          
          {placedBits.length === 0 ? (
            <div className="text-center text-gray-500 py-4">
              <p className="text-xs">No bits loaded</p>
              <p className="text-xs mt-1">Select a bit from the library</p>
            </div>
          ) : (
            <div className="space-y-2">
              {placedBits.map((instance) => {
                const bit = getBit(instance.bitId)
                const joint = getBone(instance.jointId)
                if (!bit || !joint) return null
                
                return (
                  <div 
                    key={instance.id}
                    className={`p-3 rounded border cursor-pointer transition-colors ${
                      selectedInstanceId === instance.id 
                        ? 'bg-gray-800 border-blue-500' 
                        : 'bg-gray-850 border-gray-700 hover:border-gray-600'
                    }`}
                    onClick={() => selectInstance(instance.id)}
                  >
                    <div className="flex justify-between items-start">
                      <div className="flex-1">
                        <div className="text-sm text-white font-medium">{bit.name}</div>
                        <div className="text-xs text-gray-500 mt-1">
                          Joint: {joint.name}
                        </div>
                        <div className="text-xs text-gray-500">
                          Material: {instance.material.presetId ? (materials.find(m => m.id === instance.material.presetId)?.name ?? instance.material.presetId) : 'Custom'}
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          handleRemoveBit(instance.id)
                        }}
                        className="text-red-400 hover:text-red-300 text-xs px-2 py-1"
                        title="Remove bit"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
        
        {/* Material Selector - shown when a bit is selected */}
        {selectedInstance && (
          <div className="mt-6 space-y-3">
            <h3 className="text-sm font-semibold text-gray-400 uppercase">Material</h3>
            
            <div className="space-y-2">
              <label className="text-xs text-gray-500">Select Material</label>
              <select
                value={selectedInstance.material.presetId ?? 'default'}
                onChange={(e) => handleMaterialChange(selectedInstance.id, e.target.value)}
                className="w-full px-3 py-2 bg-gray-800 text-white text-sm rounded border border-gray-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="default">Default (Original)</option>
                <optgroup label="Metals">
                  {getMaterialsByCategory('metal').map(mat => (
                    <option key={mat.id} value={mat.id}>{mat.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Painted">
                  {getMaterialsByCategory('painted').map(mat => (
                    <option key={mat.id} value={mat.id}>{mat.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Weathered">
                  {getMaterialsByCategory('weathered').map(mat => (
                    <option key={mat.id} value={mat.id}>{mat.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Special">
                  {getMaterialsByCategory('special').map(mat => (
                    <option key={mat.id} value={mat.id}>{mat.name}</option>
                  ))}
                </optgroup>
              </select>
              
              {/* Material Preview */}
              <div className="text-xs text-gray-500 mt-2">
                {materials.find(m => m.id === (selectedInstance.material.presetId ?? 'default'))?.description}
              </div>
            </div>
          </div>
        )}
        
        {/* Avatar Info Section (always visible at bottom) */}
        <div className="mt-8 pt-4 border-t border-gray-800 space-y-3">
          <div>
            <label className="text-xs text-gray-500 uppercase">Avatar Name</label>
            <input
              type="text"
              value={avatarName}
              onChange={(e) => setAvatarName(e.target.value)}
              className="w-full mt-1 px-3 py-2 bg-gray-800 text-white text-sm rounded border border-gray-700 focus:border-blue-500 focus:outline-none"
              placeholder="Enter avatar name"
            />
          </div>
          
          <div className="text-xs text-gray-500 space-y-1">
            <div className="flex justify-between">
              <span>Bits:</span>
              <span className="text-gray-300">{placedBits.length}</span>
            </div>
            <div className="flex justify-between">
              <span>Triangles:</span>
              <span className="text-gray-300">0</span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}
