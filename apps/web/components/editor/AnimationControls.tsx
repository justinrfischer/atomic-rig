'use client'

import { useState, useEffect } from 'react'
import * as AnimationManager from '@/lib/animationManager'
import { Play, Pause, ChevronDown, ChevronUp } from 'lucide-react'

/**
 * Animation Controls - Bottom panel for animation playback
 */
export default function AnimationControls() {
  const [isCollapsed, setIsCollapsed] = useState(true)
  const [currentAnimation, setCurrentAnimation] = useState<string | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0)
  const [availableAnimations, setAvailableAnimations] = useState<string[]>([])
  
  // Update animation state
  const refreshAnimationState = () => {
    setAvailableAnimations(AnimationManager.getAvailableAnimations())
    setCurrentAnimation(AnimationManager.getCurrentAnimation())
    setIsPlaying(AnimationManager.isPlaying())
    setPlaybackSpeed(AnimationManager.getPlaybackSpeed())
  }
  
  // Initial load
  useEffect(() => {
    refreshAnimationState()
    const interval = setInterval(refreshAnimationState, 1000)
    return () => clearInterval(interval)
  }, [])
  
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
  
  if (availableAnimations.length === 0) {
    return null // Don't show if no animations
  }
  
  return (
    <div className="fixed bottom-0 left-0 right-0 bg-gray-900 border-t border-gray-800 z-50">
      {/* Collapse/Expand Header */}
      <button
        onClick={() => setIsCollapsed(!isCollapsed)}
        className="w-full px-4 py-2 flex items-center justify-between hover:bg-gray-800/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">
            Animation Controls
          </span>
          {!isCollapsed && currentAnimation && (
            <span className="text-xs text-gray-400">• {currentAnimation}</span>
          )}
        </div>
        
        {isCollapsed ? (
          <ChevronUp className="w-4 h-4 text-gray-400" />
        ) : (
          <ChevronDown className="w-4 h-4 text-gray-400" />
        )}
      </button>
      
      {/* Controls Panel */}
      {!isCollapsed && (
        <div className="px-4 py-3 border-t border-gray-800">
          <div className="flex items-center gap-4">
            {/* Play/Pause Button */}
            <button
              onClick={handlePlayPause}
              className={`p-2 rounded transition-colors ${
                isPlaying 
                  ? 'bg-blue-600 hover:bg-blue-700 text-white' 
                  : 'bg-gray-700 hover:bg-gray-600 text-gray-200'
              }`}
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4" />
              )}
            </button>
            
            {/* Animation Selector */}
            <div className="flex-1 max-w-xs">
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
            
            {/* Speed Control */}
            <div className="flex items-center gap-3 min-w-[200px]">
              <span className="text-xs text-gray-500">Speed</span>
              <input
                type="range"
                min="0.1"
                max="2.0"
                step="0.1"
                value={playbackSpeed}
                onChange={(e) => handleSpeedChange(parseFloat(e.target.value))}
                className="flex-1"
              />
              <span className="text-xs text-gray-400 w-12 text-right">
                {playbackSpeed.toFixed(1)}x
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
