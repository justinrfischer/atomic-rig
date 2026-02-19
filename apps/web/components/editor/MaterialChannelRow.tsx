'use client'

import type { ProceduralMap } from '@/lib/materialTypes'
import ProceduralMapSlot from './ProceduralMapSlot'

interface MaterialChannelRowProps {
  label: string
  value: number
  min?: number
  max?: number
  step?: number
  map?: ProceduralMap
  mapLabel?: string
  onChange: (value: number, map?: ProceduralMap) => void
  disabled?: boolean
}

/**
 * Reusable row for a single scalar PBR channel (roughness, metalness, AO, etc.)
 * Combines a slider with an optional procedural map slot.
 */
export default function MaterialChannelRow({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  map,
  mapLabel = 'Map',
  onChange,
  disabled = false,
}: MaterialChannelRowProps) {
  return (
    <div className="space-y-1">
      {/* Scalar slider */}
      <div className="flex items-center gap-2">
        <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 w-16 shrink-0">{label}</label>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={e => onChange(parseFloat(e.target.value), map)}
          disabled={disabled}
          className="flex-1"
        />
        <span className="text-xs text-slate-500 w-8 text-right">{value.toFixed(2)}</span>
      </div>

      {/* Procedural map slot */}
      <ProceduralMapSlot
        channelLabel={mapLabel}
        map={map}
        onChange={newMap => onChange(value, newMap)}
        disabled={disabled}
      />
    </div>
  )
}
