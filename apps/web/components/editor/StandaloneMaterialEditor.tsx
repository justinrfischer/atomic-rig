'use client'

import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useAvatarStore } from '@/lib/avatarStore'
import { getMaterialsByCategory, presetToChannels } from '@/lib/materials'
import { defaultChannels, type MaterialChannels, type RGBColor } from '@/lib/materialTypes'

// ─── Shared sub-components ────────────────────────────────────────────────────

function ColorPicker({
  label,
  value,
  onChange,
}: {
  label: string
  value: RGBColor
  onChange: (v: RGBColor) => void
}) {
  const toHex = (rgb: RGBColor) =>
    '#' + rgb.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')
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
        <label className="relative block shrink-0 cursor-pointer">
          <input type="color" value={hex} onChange={(e) => onChange(fromHex(e.target.value))} className="sr-only" />
          <span
            className="block w-12 h-10 rounded-xl border-2 border-blue-100 hover:border-blue-400 transition-colors shadow-inner"
            style={{ backgroundColor: hex }}
          />
        </label>
        <input
          type="text"
          value={hex.toUpperCase()}
          onChange={(e) => { const v = e.target.value.trim(); if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(fromHex(v)) }}
          maxLength={7}
          className="w-24 px-2 py-1.5 text-xs font-mono rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none tracking-wider"
        />
      </div>
    </div>
  )
}

function SubSection({ title, defaultOpen = false, children }: { title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border-b border-blue-100/40">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full px-4 py-2 flex items-center gap-1.5 text-[10px] font-bold text-slate-400 hover:text-slate-600 uppercase tracking-widest transition-colors"
      >
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        {title}
      </button>
      {open && <div className="px-4 pb-3 space-y-3">{children}</div>}
    </div>
  )
}

function SliderRow({ label, value, min, max, step, onChange }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void
}) {
  return (
    <div className="flex items-center gap-2">
      <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 w-16 shrink-0">{label}</label>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))} className="flex-1" />
      <span className="text-xs text-slate-500 w-8 text-right">{value.toFixed(2)}</span>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

interface StandaloneMaterialEditorProps {
  value: MaterialChannels
  onChange: (ch: MaterialChannels) => void
}

export default function StandaloneMaterialEditor({ value, onChange }: StandaloneMaterialEditorProps) {
  const { savedMaterials, saveCustomMaterial, deleteCustomMaterial } = useAvatarStore()
  const [saveNameInput, setSaveNameInput] = useState('')
  const [showSaveInput, setShowSaveInput] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)

  // Merge with defaults so missing sub-channels don't crash
  const d = defaultChannels(value.presetId)
  const ch: MaterialChannels = {
    ...d, ...value,
    albedo:    { ...d.albedo,    ...value.albedo },
    roughness: { ...d.roughness, ...value.roughness },
    metalness: { ...d.metalness, ...value.metalness },
    normal:    { ...d.normal,    ...value.normal },
    ao:        { ...d.ao,        ...value.ao },
    emission:  { ...d.emission,  ...value.emission },
  }

  function update(patch: Partial<MaterialChannels>) {
    onChange({
      ...ch,
      ...patch,
      ...(patch.albedo    && { albedo:    { ...ch.albedo,    ...patch.albedo } }),
      ...(patch.roughness && { roughness: { ...ch.roughness, ...patch.roughness } }),
      ...(patch.metalness && { metalness: { ...ch.metalness, ...patch.metalness } }),
      ...(patch.normal    && { normal:    { ...ch.normal,    ...patch.normal } }),
      ...(patch.ao        && { ao:        { ...ch.ao,        ...patch.ao } }),
      ...(patch.emission  && { emission:  { ...ch.emission,  ...patch.emission } }),
    })
  }

  const handleSave = () => {
    const name = saveNameInput.trim()
    if (!name) return
    saveCustomMaterial(name, ch)
    setSaveNameInput('')
    setShowSaveInput(false)
  }

  return (
    <div className="space-y-0">
      {/* ── Preset / Saved ─────────────────────────────────────────────────── */}
      <div className="px-4 py-3 space-y-2 border-b border-blue-100/50">
        <div className="space-y-1">
          <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Preset</label>
          <select
            value={ch.presetId ?? 'default'}
            onChange={(e) => onChange(e.target.value === 'default' ? defaultChannels('default') : presetToChannels(e.target.value))}
            className="w-full px-3 py-1.5 text-xs rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none"
          >
            <option value="default">Default (Original)</option>
            <optgroup label="Metals">
              {getMaterialsByCategory('metal').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </optgroup>
            <optgroup label="Painted">
              {getMaterialsByCategory('painted').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </optgroup>
            <optgroup label="Weathered">
              {getMaterialsByCategory('weathered').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </optgroup>
            <optgroup label="Special">
              {getMaterialsByCategory('special').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </optgroup>
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Saved Materials</label>
          <select
            value=""
            onChange={(e) => { if (e.target.value) { const s = savedMaterials.find(m => m.id === e.target.value); if (s) onChange(s.channels) } }}
            disabled={savedMaterials.length === 0}
            className="w-full px-3 py-1.5 text-xs rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none disabled:opacity-50"
          >
            <option value="">{savedMaterials.length === 0 ? 'No saved materials' : 'Apply saved…'}</option>
            {savedMaterials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          {savedMaterials.length > 0 && (
            <div className="space-y-0.5 mt-1">
              {savedMaterials.map((m) => (
                <div key={m.id} className="flex items-center justify-between text-xs text-slate-500">
                  <span className="truncate">{m.name}</span>
                  <button onClick={() => deleteCustomMaterial(m.id)} className="text-red-400 hover:text-red-500 ml-2 shrink-0">×</button>
                </div>
              ))}
            </div>
          )}
        </div>

        {showSaveInput ? (
          <div className="flex gap-1">
            <input type="text" value={saveNameInput} onChange={(e) => setSaveNameInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()} placeholder="Material name…" autoFocus
              className="flex-1 px-3 py-1.5 text-xs rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none" />
            <button onClick={handleSave} className="text-xs text-blue-500 hover:text-blue-600 px-1 font-semibold">Save</button>
            <button onClick={() => setShowSaveInput(false)} className="text-xs text-slate-400 hover:text-slate-600 px-1">✕</button>
          </div>
        ) : (
          <button onClick={() => setShowSaveInput(true)} className="text-xs text-blue-500 hover:text-blue-600 font-semibold">
            + Save current as material
          </button>
        )}
      </div>

      {/* ── Core PBR channels ──────────────────────────────────────────────── */}
      <SubSection title="Albedo" defaultOpen>
        <ColorPicker label="Base Color" value={ch.albedo.color} onChange={(color) => update({ albedo: { ...ch.albedo, color } })} />
      </SubSection>

      <SubSection title="Roughness" defaultOpen>
        <SliderRow label="Roughness" value={ch.roughness.value} min={0} max={1} step={0.01}
          onChange={(v) => update({ roughness: { ...ch.roughness, value: v } })} />
      </SubSection>

      <SubSection title="Metalness" defaultOpen>
        <SliderRow label="Metalness" value={ch.metalness.value} min={0} max={1} step={0.01}
          onChange={(v) => update({ metalness: { ...ch.metalness, value: v } })} />
      </SubSection>

      <SubSection title="Emission">
        <ColorPicker label="Emission Color" value={ch.emission.color}
          onChange={(color) => update({ emission: { ...ch.emission, color } })} />
        <SliderRow label="Intensity" value={ch.emission.intensity} min={0} max={5} step={0.05}
          onChange={(v) => update({ emission: { ...ch.emission, intensity: v } })} />
      </SubSection>

      {/* ── Advanced ───────────────────────────────────────────────────────── */}
      <div className="border-t border-blue-100/40 mt-1">
        <button onClick={() => setAdvancedOpen((o) => !o)}
          className="w-full px-2 py-2 flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-slate-600 uppercase tracking-widest transition-colors">
          {advancedOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          Advanced
        </button>
        {advancedOpen && (
          <div className="space-y-0 border-t border-blue-100/40">
            <SubSection title="Clearcoat">
              <SliderRow label="Clearcoat" value={ch.clearcoat?.value ?? 0} min={0} max={1} step={0.01}
                onChange={(v) => update({ clearcoat: { value: v, roughness: ch.clearcoat?.roughness ?? 0.1 } })} />
              <SliderRow label="CC Rough" value={ch.clearcoat?.roughness ?? 0} min={0} max={1} step={0.01}
                onChange={(v) => update({ clearcoat: { value: ch.clearcoat?.value ?? 0, roughness: v } })} />
            </SubSection>
          </div>
        )}
      </div>
    </div>
  )
}
