'use client'

import { useState, useEffect } from 'react'
import { useAvatarStore, type BitInstance } from '@/lib/avatarStore'
import { getBit } from '@/lib/bitCatalog'
import { getBone, getAllBoneNames, type SkeletonBone } from '@/lib/skeleton'
import { ChevronDown, ChevronRight, Save } from 'lucide-react'
import MaterialEditor from './MaterialEditor'
import { useSaveAvatar } from '@/lib/hooks/useSaveAvatar'
import { useUser } from '@clerk/nextjs'
import BitEditorModal from './BitEditorModal'

/**
 * Properties Panel Configuration
 * Easy to extend - add new selectable types here
 */
type SelectableType = 'bit' | 'avatar' | 'none'

interface PropertiesConfig {
  selectableTypes: SelectableType[]
}

const config: PropertiesConfig = {
  selectableTypes: ['bit', 'avatar'] // Easy to extend with 'bone', 'camera', etc.
}

/**
 * Collapsible Section Component
 */
function PropertySection({ 
  title, 
  defaultOpen = false, 
  children 
}: { 
  title: string
  defaultOpen?: boolean
  children: React.ReactNode 
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen)
  
  return (
    <div className="border-b border-blue-100/50">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-5 py-3 flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-slate-500 hover:bg-blue-50/40 transition-colors"
      >
        <span>{title}</span>
        {isOpen ? (
          <ChevronDown className="w-3.5 h-3.5" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5" />
        )}
      </button>
      
      {isOpen && (
        <div className="px-5 pb-4 space-y-3">
          {children}
        </div>
      )}
    </div>
  )
}

/**
 * Number Input Component
 */
function NumberInput({
  label,
  value,
  onChange,
  disabled = false,
  step = 0.01,
  min,
  max
}: {
  label: string
  value: number
  onChange: (value: number) => void
  disabled?: boolean
  step?: number
  min?: number
  max?: number
}) {
  const [inputValue, setInputValue] = useState(value.toFixed(3))
  
  // Update local state when prop changes (e.g., from undo/redo)
  useEffect(() => {
    setInputValue(value.toFixed(3))
  }, [value])
  
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputValue(e.target.value)
  }
  
  const handleBlur = () => {
    const numValue = parseFloat(inputValue) || 0
    // Apply min/max constraints
    const constrainedValue = Math.max(min ?? -Infinity, Math.min(max ?? Infinity, numValue))
    onChange(constrainedValue)
    setInputValue(constrainedValue.toFixed(3))
  }
  
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleBlur()
      e.currentTarget.blur()
    }
  }
  
  return (
    <div className="flex items-center justify-between gap-2">
      <label className="text-[10px] font-bold text-slate-400 w-5 flex-shrink-0">{label}</label>
      <input
        type="text"
        value={inputValue}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        className={`flex-1 px-2 py-1.5 text-xs rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none transition-colors ${
          disabled ? 'opacity-50 cursor-not-allowed' : ''
        }`}
      />
    </div>
  )
}

/**
 * Color Picker Component
 */
function ColorPicker({
  label,
  value,
  onChange,
  disabled = false
}: {
  label: string
  value: [number, number, number]
  onChange: (value: [number, number, number]) => void
  disabled?: boolean
}) {
  // Convert 0-1 RGB to hex
  const toHex = (rgb: [number, number, number]) => {
    const r = Math.round(rgb[0] * 255).toString(16).padStart(2, '0')
    const g = Math.round(rgb[1] * 255).toString(16).padStart(2, '0')
    const b = Math.round(rgb[2] * 255).toString(16).padStart(2, '0')
    return `#${r}${g}${b}`
  }
  
  // Convert hex to 0-1 RGB
  const fromHex = (hex: string): [number, number, number] => {
    const r = parseInt(hex.slice(1, 3), 16) / 255
    const g = parseInt(hex.slice(3, 5), 16) / 255
    const b = parseInt(hex.slice(5, 7), 16) / 255
    return [r, g, b]
  }
  
  return (
    <div className="space-y-2">
      <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</label>
      <div className="flex gap-2 items-center">
        <input
          type="color"
          value={toHex(value)}
          onChange={(e) => onChange(fromHex(e.target.value))}
          disabled={disabled}
          className={`w-10 h-8 rounded-xl border border-blue-100 cursor-pointer flex-shrink-0 ${
            disabled ? 'opacity-50 cursor-not-allowed' : ''
          }`}
        />
        <div className="flex gap-1 flex-1">
          {(['R','G','B'] as const).map((ch, i) => (
            <input key={ch}
              type="number"
              value={value[i].toFixed(2)}
              onChange={(e) => {
                const next: [number, number, number] = [...value] as [number, number, number]
                next[i] = parseFloat(e.target.value) || 0
                onChange(next)
              }}
              disabled={disabled}
              step={0.01} min={0} max={1}
              placeholder={ch}
              className={`w-full px-2 py-1.5 text-xs rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none ${
                disabled ? 'opacity-50 cursor-not-allowed' : ''
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * Transform Properties Component
 */
function TransformProperties({ instance }: { instance: BitInstance }) {
  const { updateBitPosition, updateBitRotation, updateBitScale, startTransform, endTransform } = useAvatarStore()
  
  // Convert radians to degrees for display
  const radToDeg = (rad: number) => (rad * 180) / Math.PI
  const degToRad = (deg: number) => (deg * Math.PI) / 180
  
  const handlePositionChange = (axis: number, value: number) => {
    const newPos: [number, number, number] = [...instance.transform.position] as [number, number, number]
    newPos[axis] = value
    updateBitPosition(instance.id, newPos)
    // Notify TransformableBit to update THREE.js object
    window.dispatchEvent(new CustomEvent('avatarTransformsUpdated', { 
      detail: { instanceId: instance.id } 
    }))
  }
  
  const handleRotationChange = (axis: number, value: number) => {
    const newRot: [number, number, number] = [...instance.transform.rotation] as [number, number, number]
    newRot[axis] = degToRad(value)
    updateBitRotation(instance.id, newRot)
    // Notify TransformableBit to update THREE.js object
    window.dispatchEvent(new CustomEvent('avatarTransformsUpdated', { 
      detail: { instanceId: instance.id } 
    }))
  }
  
  const handleScaleChange = (axis: number, value: number) => {
    const newScale: [number, number, number] = [...instance.transform.scale] as [number, number, number]
    newScale[axis] = value
    updateBitScale(instance.id, newScale)
    // Notify TransformableBit to update THREE.js object
    window.dispatchEvent(new CustomEvent('avatarTransformsUpdated', { 
      detail: { instanceId: instance.id } 
    }))
  }
  
  return (
    <PropertySection title="Transform" defaultOpen={true}>
      {/* Translate */}
      <div className="space-y-2">
        <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Translate</div>
        <NumberInput
          label="X"
          value={instance.transform.position[0]}
          onChange={(v) => handlePositionChange(0, v)}
          step={0.01}
        />
        <NumberInput
          label="Y"
          value={instance.transform.position[1]}
          onChange={(v) => handlePositionChange(1, v)}
          step={0.01}
        />
        <NumberInput
          label="Z"
          value={instance.transform.position[2]}
          onChange={(v) => handlePositionChange(2, v)}
          step={0.01}
        />
      </div>
      
      {/* Rotation (in degrees) */}
      <div className="space-y-2">
        <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Rotation</div>
        <NumberInput
          label="X"
          value={radToDeg(instance.transform.rotation[0])}
          onChange={(v) => handleRotationChange(0, v)}
          step={1}
        />
        <NumberInput
          label="Y"
          value={radToDeg(instance.transform.rotation[1])}
          onChange={(v) => handleRotationChange(1, v)}
          step={1}
        />
        <NumberInput
          label="Z"
          value={radToDeg(instance.transform.rotation[2])}
          onChange={(v) => handleRotationChange(2, v)}
          step={1}
        />
      </div>
      
      {/* Scale */}
      <div className="space-y-2">
        <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Scale</div>
        <NumberInput
          label="X"
          value={instance.transform.scale[0]}
          onChange={(v) => handleScaleChange(0, v)}
          step={0.01}
          min={0.001}
        />
        <NumberInput
          label="Y"
          value={instance.transform.scale[1]}
          onChange={(v) => handleScaleChange(1, v)}
          step={0.01}
          min={0.001}
        />
        <NumberInput
          label="Z"
          value={instance.transform.scale[2]}
          onChange={(v) => handleScaleChange(2, v)}
          step={0.01}
          min={0.001}
        />
      </div>
    </PropertySection>
  )
}

/**
 * Material Properties Component — delegates to full MaterialEditor
 */
function MaterialProperties({ instance }: { instance: BitInstance }) {
  return (
    <PropertySection title="Material" defaultOpen={true}>
      <MaterialEditor instance={instance} />
    </PropertySection>
  )
}

/**
 * Attachment Properties Component
 */
function AttachmentProperties({ instance }: { instance: BitInstance }) {
  const { changeBitJoint } = useAvatarStore()
  const boneNames = getAllBoneNames()
  const bit = getBit(instance.bitId)
  const bone = getBone(instance.jointId)

  const handleBoneChange = (newBoneId: string) => {
    changeBitJoint(instance.id, newBoneId)
  }
  
  return (
    <PropertySection title="Attachment" defaultOpen={false}>
      {/* Bit Type */}
      <div className="space-y-1.5">
        <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Bit</label>
        <input type="text" value={bit?.name || 'Unknown'} disabled
          className="w-full px-3 py-1.5 text-xs rounded-xl border bg-slate-50 text-slate-400 border-blue-100 cursor-not-allowed" />
      </div>
      
      {/* Bone/Joint */}
      <div className="space-y-1.5">
        <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Bone</label>
        <select value={instance.jointId} onChange={(e) => handleBoneChange(e.target.value)}
          className="w-full px-3 py-1.5 text-xs rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none">
          {boneNames.map((boneName) => (
            <option key={boneName} value={boneName}>{boneName}</option>
          ))}
        </select>
      </div>
      
      {/* Instance ID */}
      <div className="space-y-1.5">
        <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">ID</label>
        <input type="text" value={instance.id} disabled
          className="w-full px-3 py-1.5 text-[10px] rounded-xl border bg-slate-50 text-slate-400 border-blue-100 cursor-not-allowed font-mono" />
      </div>
    </PropertySection>
  )
}

/**
 * Bit Actions Component
 */
function BitActions({ instance }: { instance: BitInstance }) {
  const { removeBit, mirrorBit } = useAvatarStore()
  const { user } = useUser()
  const [editBitId, setEditBitId] = useState<string | null>(null)

  const bit = getBit(instance.bitId)
  const isOwner = !!(bit?.isCustom && user)

  const handleRemove = () => {
    if (confirm('Remove this bit from the avatar?')) {
      removeBit(instance.id)
    }
  }

  return (
    <>
      <PropertySection title="Actions" defaultOpen={false}>
        <div className="space-y-2.5">
          <button
            onClick={() => setEditBitId(instance.bitId)}
            className="w-full py-2.5 text-xs font-semibold rounded-2xl border border-blue-200/50 text-indigo-700 hover:bg-blue-50 transition-colors"
            style={{ background: 'rgba(59,130,246,0.08)' }}
          >
            {isOwner ? 'Edit Bit' : 'View Bit'}
          </button>
          <button onClick={() => mirrorBit(instance.id, 'leftToRight', true)}
            className="w-full py-2.5 text-xs font-semibold rounded-2xl border border-blue-200/50 text-indigo-700 hover:bg-blue-50 transition-colors"
            style={{ background: 'rgba(59,130,246,0.08)' }}>
            Mirror Left → Right
          </button>
          <button onClick={() => mirrorBit(instance.id, 'rightToLeft', true)}
            className="w-full py-2.5 text-xs font-semibold rounded-2xl border border-blue-200/50 text-indigo-700 hover:bg-blue-50 transition-colors"
            style={{ background: 'rgba(59,130,246,0.08)' }}>
            Mirror Right → Left
          </button>
          <button onClick={handleRemove}
            className="w-full py-2.5 text-xs font-semibold rounded-2xl border border-red-200/60 text-red-500 hover:bg-red-50 transition-colors">
            Remove Bit
          </button>
        </div>
      </PropertySection>
      <BitEditorModal
        bitId={editBitId}
        onClose={() => setEditBitId(null)}
      />
    </>
  )
}

/**
 * Background color presets
 */
const BG_PRESETS = [
  '#e8eef8',
  '#ffffff',
  '#f0f0f0',
  '#808080',
  '#1a1a2e',
  '#000000',
]

/**
 * Avatar Properties Component
 */
function AvatarProperties() {
  const {
    avatarName,
    setAvatarName,
    avatarMetadata,
    setAvatarMetadata,
    placedBits,
    showSkeletonHelpers,
    showEnvironment,
    showJointHandles,
    showGrid,
    toggleSkeletonHelpers,
    toggleEnvironment,
    toggleJointHandles,
    toggleGrid,
    backgroundColor,
    setBackgroundColor,
    splatPosition,
    splatRotation,
    splatScale,
    splatVisible,
    setSplatPosition,
    setSplatRotation,
    setSplatScale,
    setSplatVisible,
    resetSplat,
    vertexCount,
  } = useAvatarStore()

  return (
    <div className="space-y-0">
      <PropertySection title="Avatar Info" defaultOpen={true}>
        {/* Avatar Name */}
        <div className="space-y-1.5">
          <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Name</label>
          <input type="text" value={avatarName} onChange={(e) => setAvatarName(e.target.value)}
            className="w-full px-3 py-1.5 text-xs rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none"
            placeholder="Avatar name" />
        </div>
        
        {/* Description */}
        <div className="space-y-1.5">
          <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Description</label>
          <textarea value={avatarMetadata.description} onChange={(e) => setAvatarMetadata({ description: e.target.value })}
            className="w-full px-3 py-1.5 text-xs rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none resize-none"
            placeholder="Optional description" rows={3} />
        </div>
        
        {/* Tags */}
        <div className="space-y-1.5">
          <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Tags</label>
          <input type="text" value={(avatarMetadata.tags ?? []).join(', ')}
            onChange={(e) => setAvatarMetadata({ tags: e.target.value.split(',').map(t => t.trim()).filter(t => t) })}
            className="w-full px-3 py-1.5 text-xs rounded-xl border bg-white/60 text-slate-700 border-blue-100 focus:border-blue-300 focus:outline-none"
            placeholder="tag1, tag2, tag3" />
        </div>
      </PropertySection>
      
      <PropertySection title="Viewport Settings" defaultOpen={true}>
        <div className="space-y-3">
          {([['Show Skeleton Helpers', showSkeletonHelpers, toggleSkeletonHelpers], ['Show Environment', showEnvironment, toggleEnvironment], ['Show Joint Handles', showJointHandles, toggleJointHandles], ['Show Grid', showGrid, toggleGrid]] as [string, boolean, () => void][]).map(([label, checked, toggle]) => (
            <label key={label} className="flex items-center justify-between cursor-pointer">
              <span className="text-xs text-slate-500">{label}</span>
              <input type="checkbox" checked={checked} onChange={toggle}
                className="w-4 h-4 rounded border-blue-200 text-blue-600 accent-blue-500 cursor-pointer" />
            </label>
          ))}
        </div>
      </PropertySection>

      <PropertySection title="Background" defaultOpen={true}>
        <div className="flex items-center gap-2 flex-wrap">
          {BG_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              title={preset}
              onClick={() => setBackgroundColor(preset)}
              className={`w-6 h-6 rounded border-2 transition-all ${
                backgroundColor === preset
                  ? 'border-blue-500 scale-110'
                  : 'border-transparent hover:border-blue-300'
              }`}
              style={{ backgroundColor: preset }}
            />
          ))}
          <div title="Custom color" className="relative w-6 h-6">
            <div
              className="block w-6 h-6 rounded border-2 border-dashed border-blue-200 cursor-pointer focus-within:border-blue-500"
              style={{ backgroundColor }}
            />
            <input
              type="color"
              value={backgroundColor}
              onChange={(e) => setBackgroundColor(e.target.value)}
              className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
            />
          </div>
        </div>
      </PropertySection>

      {showEnvironment && (
        <PropertySection title="Scene Environment" defaultOpen={true}>
          <div className="space-y-3">
            {/* Visibility */}
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-xs text-slate-500">Background Visible</span>
              <input type="checkbox" checked={splatVisible} onChange={() => setSplatVisible(!splatVisible)}
                className="w-4 h-4 rounded border-blue-200 text-blue-600 accent-blue-500 cursor-pointer" />
            </label>

            {/* Position */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Position</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['X', 'Y', 'Z'] as const).map((axis, i) => (
                  <div key={axis}>
                    <label className="text-[10px] text-slate-400">{axis}</label>
                    <input type="number" step="0.1"
                      value={splatPosition[i].toFixed(2)}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value) || 0
                        const next: [number, number, number] = [...splatPosition] as [number, number, number]
                        next[i] = v
                        setSplatPosition(next)
                      }}
                      className="w-full px-2 py-1 text-xs bg-white/60 border border-blue-100 text-slate-700 rounded-lg focus:outline-none focus:border-blue-300"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Rotation */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Rotation (rad)</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['X', 'Y', 'Z'] as const).map((axis, i) => (
                  <div key={axis}>
                    <label className="text-[10px] text-slate-400">{axis}</label>
                    <input type="number" step="0.1"
                      value={splatRotation[i].toFixed(2)}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value) || 0
                        const next: [number, number, number] = [...splatRotation] as [number, number, number]
                        next[i] = v
                        setSplatRotation(next)
                      }}
                      className="w-full px-2 py-1 text-xs bg-white/60 border border-blue-100 text-slate-700 rounded-lg focus:outline-none focus:border-blue-300"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Scale */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Scale</label>
              <input type="number" step="0.1" min="0.01"
                value={splatScale}
                onChange={(e) => setSplatScale(parseFloat(e.target.value) || 1)}
                className="w-full px-2 py-1 text-xs bg-white/60 border border-blue-100 text-slate-700 rounded-lg focus:outline-none focus:border-blue-300"
              />
            </div>

            {/* Actions */}
            <div className="flex gap-1.5 pt-1 border-t border-blue-50">
              <button onClick={resetSplat}
                className="flex-1 px-2 py-1.5 text-xs bg-white/60 hover:bg-slate-100 text-slate-600 border border-blue-100 rounded-lg transition-colors">
                Reset
              </button>
              <button onClick={() => setSplatRotation([splatRotation[0], splatRotation[1], (splatRotation[2] + Math.PI) % (2 * Math.PI)])}
                className="flex-1 px-2 py-1.5 text-xs bg-white/60 hover:bg-slate-100 text-slate-600 border border-blue-100 rounded-lg transition-colors">
                Flip 180°
              </button>
            </div>
          </div>
        </PropertySection>
      )}
      
      <PropertySection title="Statistics" defaultOpen={false}>
        <div className="space-y-2 text-xs">
          {([
            ['Total Bits', placedBits.length],
            ['Unique Bit Types', new Set(placedBits.map(b => b.bitId)).size],
            ['Bones Used', new Set(placedBits.map(b => b.jointId)).size],
            ['Vertices', vertexCount > 0 ? vertexCount.toLocaleString() : '—'],
          ] as [string, string | number][]).map(([k, v]) => (
            <div key={k} className="flex justify-between">
              <span className="text-slate-400">{k}</span>
              <span className="font-semibold text-slate-700">{v}</span>
            </div>
          ))}
        </div>
      </PropertySection>
    </div>
  )
}

/**
 * Main Properties Panel Component
 */
export default function PropertiesPanelNew() {
  const { 
    selectedInstanceId,
    placedBits,
    showSkeletonHelpers,
    showEnvironment,
    showJointHandles,
    toggleSkeletonHelpers,
    toggleEnvironment,
    toggleJointHandles
  } = useAvatarStore()
  const selectedInstance = placedBits.find(bit => bit.id === selectedInstanceId)
  const { isSaving, isDirty, handleSave } = useSaveAvatar()
  
  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Save button strip */}
      <div className="flex-shrink-0 px-4 py-2.5 border-b border-blue-100/50 bg-white/40">
        <button
          onClick={handleSave}
          disabled={isSaving || !isDirty}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold transition-all
            disabled:opacity-40 disabled:cursor-not-allowed
            bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400
            text-white"
        >
          {isSaving ? (
            <>
              <svg className="animate-spin w-3.5 h-3.5" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
              Saving…
            </>
          ) : !isDirty ? (
            <>
              <Save className="w-3.5 h-3.5" />
              Saved
            </>
          ) : (
            <>
              <Save className="w-3.5 h-3.5" />
              Save Avatar
            </>
          )}
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {selectedInstance ? (
          <div>
            <div className="px-5 py-3 border-b border-blue-100/50">
              <div className="text-sm font-semibold text-slate-800">
                {getBit(selectedInstance.bitId)?.name || 'Unknown Bit'}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {getBone(selectedInstance.jointId)?.name || 'Unknown Bone'}
              </div>
            </div>
            <TransformProperties instance={selectedInstance} />
            <MaterialProperties instance={selectedInstance} />
            <AttachmentProperties instance={selectedInstance} />
            <BitActions instance={selectedInstance} />
          </div>
        ) : (
          <div>
            <div className="px-5 py-3 border-b border-blue-100/50">
              <div className="text-sm font-semibold text-slate-800">Avatar</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Global properties</div>
            </div>
            <AvatarProperties />
          </div>
        )}
      </div>
    </div>
  )
}
