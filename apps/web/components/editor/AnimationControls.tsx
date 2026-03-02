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

  const Divider = () => <div className="h-5 w-px bg-blue-200/60 flex-shrink-0" />

  return (
    <div
      data-tour="animation-controls"
      className="fixed bottom-6 z-50 glass-pill rounded-full flex items-center gap-1 px-3 py-2"
      style={{
        // Right panel is w-96 (24rem) + right-6 (1.5rem) = 25.5rem from right edge.
        // Center of the remaining space: (100vw - 25.5rem) / 2.
        // translateX(-50%) centers the pill on that point.
        left: 'calc((100vw - 25.5rem) / 2)',
        transform: 'translateX(-50%)',
        maxWidth: 'calc(100vw - 25.5rem - 4rem)',
      }}
    >
      {/* Play/Pause */}
      <button
        onClick={handlePlayPause}
        className={`w-8 h-8 rounded-full flex items-center justify-center transition-all flex-shrink-0 ${
          isPlaying
            ? 'blue-glow-btn'
            : 'hover:bg-white/60'
        }`}
        style={isPlaying ? { background: 'var(--color-soft-blue-btn)', border: '1px solid rgba(59,130,246,0.2)' } : {}}
        title={isPlaying ? 'Pause' : 'Play'}
      >
        {isPlaying ? (
          <Pause className="w-3.5 h-3.5 neon-icon" />
        ) : (
          <Play className="w-3.5 h-3.5 text-slate-500" />
        )}
      </button>

      <Divider />

      {/* Animation label + selector */}
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 flex-shrink-0">Anim</span>
        <select
          value={currentAnimation || ''}
          onChange={(e) => handleAnimationChange(e.target.value)}
          className="text-xs text-slate-700 bg-transparent border-none outline-none cursor-pointer truncate max-w-[120px]"
        >
          {availableAnimations.map(anim => (
            <option key={anim} value={anim}>{anim}</option>
          ))}
        </select>
      </div>

      <Divider />

      {/* Speed */}
      <div className="flex items-center gap-2 flex-shrink-0">
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Speed</span>
        <input
          type="range"
          min="0.1"
          max="2.0"
          step="0.1"
          value={playbackSpeed}
          onChange={(e) => handleSpeedChange(parseFloat(e.target.value))}
          className="w-24"
        />
        <span className="text-[11px] text-slate-500 w-8 text-right font-mono">
          {playbackSpeed.toFixed(1)}×
        </span>
      </div>

      {/* Collapse toggle */}
      <button
        onClick={() => setIsCollapsed(!isCollapsed)}
        className="w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-white/60 transition-colors flex-shrink-0 ml-0.5"
      >
        {isCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
      </button>
    </div>
  )
}
