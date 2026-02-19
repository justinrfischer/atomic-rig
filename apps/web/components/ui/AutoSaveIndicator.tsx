/**
 * AutoSaveIndicator - Shows auto-save status in the navbar
 * 
 * Displays save state, last save time, and storage usage
 */

'use client'

import { useAvatarStore } from '@/lib/avatarStore'
import { getAutoSaveAge } from '@/lib/autoSave'

interface AutoSaveIndicatorProps {
  isSaving: boolean
  lastSaveTime: Date | null
  storageUsage: number
  compact?: boolean
}

export function AutoSaveIndicator({
  isSaving,
  lastSaveTime,
  storageUsage,
  compact = false,
}: AutoSaveIndicatorProps) {
  const isDirty = useAvatarStore((state) => state.isDirty)
  
  // Determine status
  let statusText = ''
  let statusColor = ''
  let icon = null
  
  if (isSaving) {
    statusText = 'Saving...'
    statusColor = 'text-blue-400'
    icon = (
      <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24">
        <circle 
          className="opacity-25" 
          cx="12" 
          cy="12" 
          r="10" 
          stroke="currentColor" 
          strokeWidth="4"
        />
        <path 
          className="opacity-75" 
          fill="currentColor" 
          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
        />
      </svg>
    )
  } else if (isDirty) {
    statusText = 'Unsaved changes'
    statusColor = 'text-orange-400'
    icon = (
      <div className="w-2 h-2 bg-orange-400 rounded-full animate-pulse" />
    )
  } else if (lastSaveTime) {
    const isoString = lastSaveTime.toISOString()
    const age = getAutoSaveAge(isoString)
    statusText = `Auto-saved ${age}`
    statusColor = 'text-green-400'
    icon = (
      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path 
          strokeLinecap="round" 
          strokeLinejoin="round" 
          strokeWidth={2} 
          d="M5 13l4 4L19 7" 
        />
      </svg>
    )
  } else {
    statusText = 'Not saved'
    statusColor = 'text-zinc-500'
    icon = null
  }
  
  // Show warning if storage usage is high
  const showStorageWarning = storageUsage >= 80

  // Compact mode: just a colored dot with tooltip
  if (compact) {
    const dotColor = isSaving ? 'bg-blue-400 animate-pulse' : isDirty ? 'bg-orange-400 animate-pulse' : lastSaveTime ? 'bg-green-400' : 'bg-slate-400'
    const tip = isSaving ? 'Saving…' : isDirty ? 'Unsaved changes' : lastSaveTime ? `Saved ${getAutoSaveAge(lastSaveTime.toISOString())}` : 'Not saved'
    return (
      <div className="rm-tooltip-parent relative flex items-center justify-center w-5 h-5">
        <span className={`w-2 h-2 rounded-full ${dotColor}`} />
        <span className="rm-tooltip">{tip}</span>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 text-xs">
      {/* Status Indicator */}
      <div className={`flex items-center gap-1.5 ${statusColor}`}>
        {icon}
        <span>{statusText}</span>
      </div>
      
      {/* Storage Warning */}
      {showStorageWarning && (
        <div 
          className="flex items-center gap-1 text-yellow-500 cursor-help"
          title={`Storage ${Math.round(storageUsage)}% full. Consider exporting old avatars.`}
        >
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path 
              strokeLinecap="round" 
              strokeLinejoin="round" 
              strokeWidth={2} 
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" 
            />
          </svg>
          <span>{Math.round(storageUsage)}%</span>
        </div>
      )}
    </div>
  )
}
