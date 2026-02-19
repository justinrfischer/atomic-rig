'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import type { ProceduralMap, MapVariant, ProceduralMapParams } from '@/lib/materialTypes'
import { 
  NOISE_VARIANTS, PATTERN_VARIANTS, VARIANT_LABELS, GENERATOR_PARAMS
} from '@/lib/materialTypes'
import { getPreviewDataURL } from '@/lib/proceduralTextures'

interface ProceduralMapSlotProps {
  channelLabel: string
  map: ProceduralMap | undefined
  onChange: (map: ProceduralMap | undefined) => void
  disabled?: boolean
}

const NO_MAP_VALUE = '__none__'

function buildDefaultMap(variant: MapVariant): ProceduralMap {
  const defs = GENERATOR_PARAMS[variant]
  const params: ProceduralMapParams = {}
  for (const def of defs) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(params as any)[def.key] = def.default
  }
  return {
    type: NOISE_VARIANTS.includes(variant as typeof NOISE_VARIANTS[number]) ? 'noise' : 'pattern',
    variant,
    params,
    resolution: 512,
  }
}

export default function ProceduralMapSlot({
  channelLabel,
  map,
  onChange,
  disabled = false,
}: ProceduralMapSlotProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Regenerate preview when map changes (debounced)
  const regeneratePreview = useCallback((m: ProceduralMap) => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      try {
        const url = getPreviewDataURL(m, 64)
        setPreviewUrl(url)
      } catch {
        setPreviewUrl(null)
      }
    }, 120)
  }, [])

  useEffect(() => {
    if (map) {
      regeneratePreview(map)
    } else {
      setPreviewUrl(null)
    }
  }, [map, regeneratePreview])

  const handleVariantChange = (value: string) => {
    if (value === NO_MAP_VALUE) {
      onChange(undefined)
      setIsExpanded(false)
      return
    }
    const newMap = buildDefaultMap(value as MapVariant)
    onChange(newMap)
    setIsExpanded(true)
  }

  const handleParamChange = (key: keyof ProceduralMapParams, value: number | [number, number, number]) => {
    if (!map) return
    const updated: ProceduralMap = {
      ...map,
      params: { ...map.params, [key]: value },
    }
    onChange(updated)
  }

  const currentVariant = map?.variant ?? NO_MAP_VALUE

  // Inline color swatches for quick editing of pattern colors (shown even when collapsed)
  const colorDefs = map ? GENERATOR_PARAMS[map.variant].filter(d => d.type === 'color') : []
  const toHexInline = (rgb: [number, number, number]) => {
    const r = Math.round(rgb[0] * 255).toString(16).padStart(2, '0')
    const g = Math.round(rgb[1] * 255).toString(16).padStart(2, '0')
    const b = Math.round(rgb[2] * 255).toString(16).padStart(2, '0')
    return `#${r}${g}${b}`
  }
  const fromHexInline = (hex: string): [number, number, number] => [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ]

  return (
    <div className="mt-1 space-y-1">
      {/* Selector row */}
      <div className="flex items-center gap-2">
        <label className="text-xs text-slate-400 w-16 shrink-0">{channelLabel}</label>
        <select
          value={currentVariant}
          onChange={e => handleVariantChange(e.target.value)}
          disabled={disabled}
          className="flex-1 px-2 py-1 text-xs rounded border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none"
        >
          <option value={NO_MAP_VALUE}>No map</option>
          <optgroup label="Noise">
            {NOISE_VARIANTS.map(v => (
              <option key={v} value={v}>{VARIANT_LABELS[v]}</option>
            ))}
          </optgroup>
          <optgroup label="Patterns">
            {PATTERN_VARIANTS.map(v => (
              <option key={v} value={v}>{VARIANT_LABELS[v]}</option>
            ))}
          </optgroup>
        </select>

        {/* Preview thumbnail */}
        {previewUrl && (
          <img
            src={previewUrl}
            alt="map preview"
            className="w-8 h-8 rounded border border-blue-100 cursor-pointer shrink-0"
            onClick={() => setIsExpanded(e => !e)}
          />
        )}
      </div>

      {/* Inline color swatches for two-color patterns (always visible when map is set) */}
      {map && colorDefs.length > 0 && (
        <div className="ml-16 flex items-center gap-2 flex-wrap">
          {colorDefs.map(def => {
            const colorVal = (map.params[def.key as keyof ProceduralMapParams] as [number, number, number] | undefined) ?? (def.default as [number, number, number])
            const hex = toHexInline(colorVal)
            return (
              <label key={def.key} className="relative flex items-center gap-1 cursor-pointer" title={def.label}>
                <input
                  type="color"
                  value={hex}
                  onChange={e => handleParamChange(def.key as keyof ProceduralMapParams, fromHexInline(e.target.value))}
                  className="sr-only"
                />
                <span
                  className="block w-7 h-5 rounded border-2 border-blue-100 hover:border-blue-400 transition-colors shadow-inner"
                  style={{ backgroundColor: hex }}
                />
                <span className="text-xs text-slate-400">{def.label}</span>
              </label>
            )
          })}
        </div>
      )}

      {/* Expanded params */}
      {map && isExpanded && (
        <div className="ml-16 space-y-1 pl-2 border-l border-blue-100/60">
          {GENERATOR_PARAMS[map.variant].map(def => {
            if (def.type === 'color') {
              const colorVal = (map.params[def.key as keyof ProceduralMapParams] as [number, number, number] | undefined) ?? (def.default as [number, number, number])
              const toHex = (rgb: [number, number, number]) => {
                const r = Math.round(rgb[0] * 255).toString(16).padStart(2, '0')
                const g = Math.round(rgb[1] * 255).toString(16).padStart(2, '0')
                const b = Math.round(rgb[2] * 255).toString(16).padStart(2, '0')
                return `#${r}${g}${b}`
              }
              const fromHex = (hex: string): [number, number, number] => [
                parseInt(hex.slice(1, 3), 16) / 255,
                parseInt(hex.slice(3, 5), 16) / 255,
                parseInt(hex.slice(5, 7), 16) / 255,
              ]
              const hex = toHex(colorVal)
              return (
                <div key={def.key} className="flex items-center gap-2">
                  <label className="text-xs text-slate-400 w-20 shrink-0">{def.label}</label>
                  <label className="relative block shrink-0 cursor-pointer">
                    <input
                      type="color"
                      value={hex}
                      onChange={e => handleParamChange(def.key as keyof ProceduralMapParams, fromHex(e.target.value))}
                      className="sr-only"
                    />
                    <span
                      className="block w-10 h-7 rounded border-2 border-blue-100 hover:border-blue-400 transition-colors shadow-inner"
                      style={{ backgroundColor: hex }}
                    />
                  </label>
                  <input
                    type="text"
                    value={hex.toUpperCase()}
                    onChange={e => {
                      const v = e.target.value.trim()
                      if (/^#[0-9a-fA-F]{6}$/.test(v)) handleParamChange(def.key as keyof ProceduralMapParams, fromHex(v))
                    }}
                    maxLength={7}
                    className="w-20 px-1.5 py-1 text-xs font-mono rounded border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none tracking-wider"
                  />
                </div>
              )
            }

            const numVal = (map.params[def.key as keyof ProceduralMapParams] as number | undefined) ?? (def.default as number)
            return (
              <div key={def.key} className="flex items-center gap-2">
                <label className="text-xs text-slate-400 w-20 shrink-0">{def.label}</label>
                <input
                  type="range"
                  min={def.min}
                  max={def.max}
                  step={def.step}
                  value={numVal}
                  onChange={e => handleParamChange(def.key as keyof ProceduralMapParams, parseFloat(e.target.value))}
                  className="flex-1"
                />
                <span className="text-xs text-slate-400 w-8 text-right">{numVal.toFixed(def.step < 1 ? 2 : 0)}</span>
              </div>
            )
          })}

          {/* Resolution selector */}
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-400 w-20 shrink-0">Resolution</label>
            <select
              value={map.resolution ?? 512}
              onChange={e => onChange({ ...map, resolution: parseInt(e.target.value) as 256 | 512 | 1024 })}
              className="flex-1 px-2 py-0.5 text-xs rounded border bg-gray-800 text-white border-gray-700"
            >
              <option value={256}>256</option>
              <option value={512}>512</option>
              <option value={1024}>1024</option>
            </select>
          </div>

          <button
            onClick={() => onChange(undefined)}
            className="text-xs text-red-400 hover:text-red-300 mt-1"
          >
            Remove map
          </button>
        </div>
      )}

      {/* Toggle expanded when map exists */}
      {map && !isExpanded && (
        <button
          onClick={() => setIsExpanded(true)}
          className="ml-16 text-xs text-blue-400 hover:text-blue-300"
        >
          Edit params
        </button>
      )}
    </div>
  )
}
