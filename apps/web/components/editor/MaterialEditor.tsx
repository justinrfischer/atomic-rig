'use client'

import { useState, useEffect } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useAvatarStore, type BitInstance } from '@/lib/avatarStore'
import { getBit } from '@/lib/bitCatalog'
import { getAllMaterials, getMaterialsByCategory } from '@/lib/materials'
import type {
  MaterialChannels,
  RGBColor,
  ProceduralMap,
} from '@/lib/materialTypes'
import { defaultChannels } from '@/lib/materialTypes'
import { readMaterialFromGlb } from '@/lib/bitUpload'
import MaterialChannelRow from './MaterialChannelRow'
import ProceduralMapSlot from './ProceduralMapSlot'

// ─── Colour Picker ────────────────────────────────────────────────────────────

function ColorPicker({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string
  value: RGBColor
  onChange: (v: RGBColor) => void
  disabled?: boolean
}) {
  const toHex = (rgb: RGBColor) => {
    const r = Math.round(rgb[0] * 255).toString(16).padStart(2, '0')
    const g = Math.round(rgb[1] * 255).toString(16).padStart(2, '0')
    const b = Math.round(rgb[2] * 255).toString(16).padStart(2, '0')
    return `#${r}${g}${b}`
  }
  const fromHex = (hex: string): RGBColor => [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ]

  const hex = toHex(value)

  return (
    <div className="space-y-1">
      {label && <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</label>}
      <div className="flex items-center gap-2">
        {/* Large dominant swatch */}
        <label className={`relative block shrink-0 cursor-pointer ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
          <input
            type="color"
            value={hex}
            onChange={e => onChange(fromHex(e.target.value))}
            disabled={disabled}
            className="sr-only"
          />
          <span
            className="block w-12 h-10 rounded-xl border-2 border-blue-100 hover:border-blue-400 transition-colors shadow-inner"
            style={{ backgroundColor: hex }}
          />
        </label>
        {/* Hex input */}
        <input
          type="text"
          value={hex.toUpperCase()}
          onChange={e => {
            const v = e.target.value.trim()
            if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(fromHex(v))
          }}
          disabled={disabled}
          maxLength={7}
          className={`w-24 px-2 py-1.5 text-xs font-mono rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none tracking-wider ${disabled ? 'opacity-50' : ''}`}
        />
      </div>
    </div>
  )
}

// ─── Collapsible Sub-Section ──────────────────────────────────────────────────

function SubSection({
  title,
  defaultOpen = false,
  children,
}: {
  title: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border-b border-blue-100/40">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full px-4 py-2 flex items-center gap-1.5 text-[10px] font-bold text-slate-400 hover:text-slate-600 uppercase tracking-widest transition-colors"
      >
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        {title}
      </button>
      {open && <div className="px-4 pb-3 space-y-3">{children}</div>}
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

interface MaterialEditorProps {
  instance: BitInstance
}

export default function MaterialEditor({ instance }: MaterialEditorProps) {
  const {
    updateBitMaterial,
    updateBitMaterialChannels,
    saveCustomMaterial,
    deleteCustomMaterial,
    applyCustomMaterial,
    savedMaterials,
    setBitMaterialFromGlb,
  } = useAvatarStore()

  useEffect(() => {
    if (instance.materialLoadedFromGlb) return
    const modelPath = getBit(instance.bitId)?.modelPath
    if (!modelPath) {
      setBitMaterialFromGlb(instance.id, instance.material)
      return
    }
    let cancelled = false
    fetch(modelPath)
      .then((r) => {
        // Guard against signed-URL expiry / 4xx returning HTML error bodies —
        // without this, an HTML payload flows through to GLTFLoader and only
        // fails inside readMaterialFromGlb, silently dropping the baked
        // material (e.g. roughness=0.75 from the GLB) for the default 0.5.
        if (!r.ok) throw new Error(`Material GLB fetch failed: HTTP ${r.status}`)
        return r.arrayBuffer()
      })
      .then((buf) => readMaterialFromGlb(buf))
      .then((channels) => {
        if (cancelled) return
        // Skip if user edited material while fetch was in-flight
        const current = useAvatarStore.getState().placedBits.find(b => b.id === instance.id)
        if (current?.materialLoadedFromGlb) return
        setBitMaterialFromGlb(instance.id, channels)
      })
      .catch(() => {
        if (!cancelled) {
          console.warn('MaterialEditor: GLB material readback failed for', instance.bitId)
          const fallback = useAvatarStore.getState().placedBits.find(b => b.id === instance.id)?.material
            ?? instance.material
          setBitMaterialFromGlb(instance.id, fallback)
        }
      })
    return () => { cancelled = true }
    // instance.id is the correct sole dependency — this runs once per new instance.
    // setBitMaterialFromGlb is a stable Zustand action reference (safe to omit).
  }, [instance.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const [saveNameInput, setSaveNameInput] = useState('')
  const [showSaveInput, setShowSaveInput] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)

  // Merge stored material with defaults so legacy instances missing sub-channels
  // (e.g. albedo, roughness) don't crash with "Cannot read properties of undefined".
  const _defaults = defaultChannels(instance.material?.presetId ?? null)
  const ch: MaterialChannels = { ..._defaults, ...instance.material,
    albedo:    { ..._defaults.albedo,    ...instance.material?.albedo },
    roughness: { ..._defaults.roughness, ...instance.material?.roughness },
    metalness: { ..._defaults.metalness, ...instance.material?.metalness },
    normal:    { ..._defaults.normal,    ...instance.material?.normal },
    ao:        { ..._defaults.ao,        ...instance.material?.ao },
    emission:  { ..._defaults.emission,  ...instance.material?.emission },
  }

  // Shorthand: update a single top-level channel key (partial merge)
  function update(patch: Partial<MaterialChannels>) {
    updateBitMaterialChannels(instance.id, patch)
  }

  // ─── Preset picker — full replace ─────────────────────────────────────────
  const handlePresetChange = (presetId: string) => {
    // updateBitMaterial does a full replace via presetToChannels internally
    updateBitMaterial(instance.id, presetId)
  }

  // ─── Save custom ───────────────────────────────────────────────────────────
  const handleSave = () => {
    const name = saveNameInput.trim()
    if (!name) return
    saveCustomMaterial(name, ch)
    setSaveNameInput('')
    setShowSaveInput(false)
  }

  return (
    <div className="space-y-0">
      {/* ── Preset / Saved row ─────────────────────────────────────────────── */}
      <div className="px-4 py-3 space-y-2 border-b border-blue-100/50">
        {/* Preset */}
        <div className="space-y-1">
          <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Preset</label>
          <select
            value={ch.presetId ?? 'default'}
            onChange={e => handlePresetChange(e.target.value)}
            className="w-full px-3 py-1.5 text-xs rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none"
          >
            <option value="default">Default (Original)</option>
            <optgroup label="Metals">
              {getMaterialsByCategory('metal').map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </optgroup>
            <optgroup label="Painted">
              {getMaterialsByCategory('painted').map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </optgroup>
            <optgroup label="Weathered">
              {getMaterialsByCategory('weathered').map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </optgroup>
            <optgroup label="Special">
              {getMaterialsByCategory('special').map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </optgroup>
          </select>
        </div>

        {/* Saved materials */}
        <div className="space-y-1">
          <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Saved Materials</label>
          <div className="flex gap-1">
            <select
              value=""
              onChange={e => { if (e.target.value) applyCustomMaterial(instance.id, e.target.value) }}
              disabled={savedMaterials.length === 0}
              className="flex-1 px-3 py-1.5 text-xs rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none disabled:opacity-50"
            >
              <option value="">{savedMaterials.length === 0 ? 'No saved materials' : 'Apply saved…'}</option>
              {savedMaterials.map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
          {/* List with delete buttons */}
          {savedMaterials.length > 0 && (
            <div className="space-y-0.5 mt-1">
              {savedMaterials.map(m => (
                <div key={m.id} className="flex items-center justify-between text-xs text-slate-500">
                  <span className="truncate">{m.name}</span>
                  <button onClick={() => deleteCustomMaterial(m.id)}
                    className="text-red-400 hover:text-red-500 ml-2 shrink-0">×</button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Save current as… */}
        {showSaveInput ? (
          <div className="flex gap-1">
            <input
              type="text"
              value={saveNameInput}
              onChange={e => setSaveNameInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSave()}
              placeholder="Material name…"
              autoFocus
              className="flex-1 px-3 py-1.5 text-xs rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none"
            />
            <button onClick={handleSave} className="text-xs text-blue-500 hover:text-blue-600 px-1 font-semibold">Save</button>
            <button onClick={() => setShowSaveInput(false)} className="text-xs text-slate-400 hover:text-slate-600 px-1">✕</button>
          </div>
        ) : (
          <button
            onClick={() => setShowSaveInput(true)}
            className="text-xs text-blue-500 hover:text-blue-600 font-semibold"
          >
            + Save current as material
          </button>
        )}
      </div>

      {/* ── Core PBR channels ──────────────────────────────────────────────── */}

      <SubSection title="Albedo" defaultOpen={true}>
        <ColorPicker
          label="Base Color"
          value={ch.albedo.color}
          onChange={color => update({ albedo: { ...ch.albedo, color } })}
        />
        <ProceduralMapSlot
          channelLabel="Albedo Map"
          map={ch.albedo.map}
          onChange={map => update({ albedo: { ...ch.albedo, map } })}
        />
      </SubSection>

      <SubSection title="Roughness" defaultOpen={true}>
        <MaterialChannelRow
          label="Roughness"
          value={ch.roughness.value}
          min={0}
          max={1}
          mapLabel="Roughness Map"
          map={ch.roughness.map}
          onChange={(value, map) => update({ roughness: { value, map } })}
        />
      </SubSection>

      <SubSection title="Metalness" defaultOpen={true}>
        <MaterialChannelRow
          label="Metalness"
          value={ch.metalness.value}
          min={0}
          max={1}
          mapLabel="Metalness Map"
          map={ch.metalness.map}
          onChange={(value, map) => update({ metalness: { value, map } })}
        />
      </SubSection>

      <SubSection title="Normal Map">
        <div className="flex items-center gap-2">
          <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 w-16 shrink-0">Scale</label>
          <input
            type="range"
            min={0}
            max={3}
            step={0.05}
            value={ch.normal.scale}
            onChange={e => update({ normal: { ...ch.normal, scale: parseFloat(e.target.value) } })}
            className="flex-1"
          />
          <span className="text-xs text-slate-500 w-8 text-right">{ch.normal.scale.toFixed(2)}</span>
        </div>
        <ProceduralMapSlot
          channelLabel="Normal Map"
          map={ch.normal.map}
          onChange={map => update({ normal: { ...ch.normal, map } })}
        />
      </SubSection>

      <SubSection title="Ambient Occlusion">
        <div className="flex items-center gap-2">
          <label className="text-xs text-[10px] font-bold uppercase tracking-widest text-slate-400 w-16 shrink-0">Intensity</label>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={ch.ao.intensity}
            onChange={e => update({ ao: { ...ch.ao, intensity: parseFloat(e.target.value) } })}
            className="flex-1"
          />
          <span className="text-xs text-slate-500 w-8 text-right">{ch.ao.intensity.toFixed(2)}</span>
        </div>
        <ProceduralMapSlot
          channelLabel="AO Map"
          map={ch.ao.map}
          onChange={map => update({ ao: { ...ch.ao, map } })}
        />
      </SubSection>

      <SubSection title="Emission" defaultOpen={false}>
        <ColorPicker
          label="Emission Color"
          value={ch.emission.color}
          onChange={color => update({ emission: { ...ch.emission, color } })}
        />
        <div className="flex items-center gap-2">
          <label className="text-xs text-[10px] font-bold uppercase tracking-widest text-slate-400 w-16 shrink-0">Intensity</label>
          <input
            type="range"
            min={0}
            max={5}
            step={0.05}
            value={ch.emission.intensity}
            onChange={e => update({ emission: { ...ch.emission, intensity: parseFloat(e.target.value) } })}
            className="flex-1"
          />
          <span className="text-xs text-slate-500 w-8 text-right">{ch.emission.intensity.toFixed(2)}</span>
        </div>
        <ProceduralMapSlot
          channelLabel="Emission Map"
          map={ch.emission.map}
          onChange={map => update({ emission: { ...ch.emission, map } })}
        />
      </SubSection>

      {/* ── Advanced ───────────────────────────────────────────────────────── */}
      <div className="border-t border-blue-100/40 mt-1">
        <button
          onClick={() => setAdvancedOpen(o => !o)}
          className="w-full px-2 py-2 flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-slate-600 uppercase tracking-widest transition-colors"
        >
          {advancedOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          Advanced
        </button>

        {advancedOpen && (
          <div className="space-y-0 border-t border-blue-100/40">

            {/* Clearcoat */}
            <SubSection title="Clearcoat">
              <MaterialChannelRow
                label="Clearcoat"
                value={ch.clearcoat?.value ?? 0}
                min={0}
                max={1}
                mapLabel=""
                onChange={(v) => update({ clearcoat: { value: v, roughness: ch.clearcoat?.roughness ?? 0.1 } })}
              />
              <div className="flex items-center gap-2">
                <label className="text-xs text-[10px] font-bold uppercase tracking-widest text-slate-400 w-16 shrink-0">CC Rough</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={ch.clearcoat?.roughness ?? 0}
                  onChange={e => update({ clearcoat: { value: ch.clearcoat?.value ?? 0, roughness: parseFloat(e.target.value) } })}
                  className="flex-1"
                />
                <span className="text-xs text-slate-500 w-8 text-right">{(ch.clearcoat?.roughness ?? 0).toFixed(2)}</span>
              </div>
            </SubSection>

            {/* Transmission */}
            <SubSection title="Transmission / Glass">
              <div className="flex items-center gap-2">
                <label className="text-xs text-[10px] font-bold uppercase tracking-widest text-slate-400 w-16 shrink-0">Transmission</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={ch.transmission?.value ?? 0}
                  onChange={e =>
                    update({
                      transmission: {
                        value: parseFloat(e.target.value),
                        ior: ch.transmission?.ior ?? 1.5,
                        thickness: ch.transmission?.thickness ?? 0.5,
                      },
                    })
                  }
                  className="flex-1"
                />
                <span className="text-xs text-slate-500 w-8 text-right">{(ch.transmission?.value ?? 0).toFixed(2)}</span>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-[10px] font-bold uppercase tracking-widest text-slate-400 w-16 shrink-0">IOR</label>
                <input
                  type="range"
                  min={1.0}
                  max={2.5}
                  step={0.01}
                  value={ch.transmission?.ior ?? 1.5}
                  onChange={e =>
                    update({
                      transmission: {
                        value: ch.transmission?.value ?? 0,
                        ior: parseFloat(e.target.value),
                        thickness: ch.transmission?.thickness ?? 0.5,
                      },
                    })
                  }
                  className="flex-1"
                />
                <span className="text-xs text-slate-500 w-8 text-right">{(ch.transmission?.ior ?? 1.5).toFixed(2)}</span>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-[10px] font-bold uppercase tracking-widest text-slate-400 w-16 shrink-0">Thickness</label>
                <input
                  type="range"
                  min={0}
                  max={5}
                  step={0.05}
                  value={ch.transmission?.thickness ?? 0}
                  onChange={e =>
                    update({
                      transmission: {
                        value: ch.transmission?.value ?? 0,
                        ior: ch.transmission?.ior ?? 1.5,
                        thickness: parseFloat(e.target.value),
                      },
                    })
                  }
                  className="flex-1"
                />
                <span className="text-xs text-slate-500 w-8 text-right">{(ch.transmission?.thickness ?? 0).toFixed(2)}</span>
              </div>
            </SubSection>

            {/* Sheen */}
            <SubSection title="Sheen (Fabric)">
              <ColorPicker
                label="Sheen Color"
                value={ch.sheen?.color ?? [1, 1, 1]}
                onChange={color =>
                  update({ sheen: { color, roughness: ch.sheen?.roughness ?? 0.5 } })
                }
              />
              <div className="flex items-center gap-2">
                <label className="text-xs text-[10px] font-bold uppercase tracking-widest text-slate-400 w-16 shrink-0">Roughness</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={ch.sheen?.roughness ?? 0.5}
                  onChange={e =>
                    update({ sheen: { color: ch.sheen?.color ?? [1, 1, 1], roughness: parseFloat(e.target.value) } })
                  }
                  className="flex-1"
                />
                <span className="text-xs text-slate-500 w-8 text-right">{(ch.sheen?.roughness ?? 0.5).toFixed(2)}</span>
              </div>
              {ch.sheen && (
                <button
                  onClick={() => update({ sheen: undefined })}
                  className="text-xs text-red-400 hover:text-red-300"
                >
                  Remove sheen
                </button>
              )}
            </SubSection>

            {/* Iridescence */}
            <SubSection title="Iridescence">
              <div className="flex items-center gap-2">
                <label className="text-xs text-[10px] font-bold uppercase tracking-widest text-slate-400 w-16 shrink-0">Strength</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={ch.iridescence?.value ?? 0}
                  onChange={e =>
                    update({ iridescence: { value: parseFloat(e.target.value), ior: ch.iridescence?.ior ?? 1.3 } })
                  }
                  className="flex-1"
                />
                <span className="text-xs text-slate-500 w-8 text-right">{(ch.iridescence?.value ?? 0).toFixed(2)}</span>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-[10px] font-bold uppercase tracking-widest text-slate-400 w-16 shrink-0">IOR</label>
                <input
                  type="range"
                  min={1.0}
                  max={2.5}
                  step={0.01}
                  value={ch.iridescence?.ior ?? 1.3}
                  onChange={e =>
                    update({ iridescence: { value: ch.iridescence?.value ?? 0, ior: parseFloat(e.target.value) } })
                  }
                  className="flex-1"
                />
                <span className="text-xs text-slate-500 w-8 text-right">{(ch.iridescence?.ior ?? 1.3).toFixed(2)}</span>
              </div>
            </SubSection>

          </div>
        )}
      </div>
    </div>
  )
}
