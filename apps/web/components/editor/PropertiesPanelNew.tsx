'use client'

import { useState, useEffect } from 'react'
import { useAvatarStore, type BitInstance } from '@/lib/avatarStore'
import { getBit } from '@/lib/bitCatalog'
import { getBone, getAllBoneNames, type SkeletonBone } from '@/lib/skeleton'
import { getAllMaterials, getMaterialsByCategory } from '@/lib/materials'
import { ChevronDown, ChevronRight } from 'lucide-react'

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
    <div className="border-b border-gray-800">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-3 py-2 flex items-center justify-between text-sm font-medium text-gray-300 hover:bg-gray-800/50 transition-colors"
      >
        <span>{title}</span>
        {isOpen ? (
          <ChevronDown className="w-4 h-4" />
        ) : (
          <ChevronRight className="w-4 h-4" />
        )}
      </button>
      
      {isOpen && (
        <div className="px-3 py-3 space-y-3 bg-gray-900/50">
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
    <div className="flex items-center justify-between">
      <label className="text-xs text-gray-500 w-8">{label}</label>
      <input
        type="text"
        value={inputValue}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        className={`flex-1 ml-2 px-2 py-1 text-sm rounded border bg-gray-800 text-white border-gray-700 focus:border-blue-500 focus:outline-none ${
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
      <label className="text-xs text-gray-500">{label}</label>
      <div className="flex gap-2 items-center">
        <input
          type="color"
          value={toHex(value)}
          onChange={(e) => onChange(fromHex(e.target.value))}
          disabled={disabled}
          className={`w-12 h-8 rounded border border-gray-700 cursor-pointer ${
            disabled ? 'opacity-50 cursor-not-allowed' : ''
          }`}
        />
        <div className="flex gap-1 flex-1">
          <input
            type="number"
            value={value[0].toFixed(2)}
            onChange={(e) => onChange([parseFloat(e.target.value) || 0, value[1], value[2]])}
            disabled={disabled}
            step={0.01}
            min={0}
            max={1}
            placeholder="R"
            className={`w-full px-2 py-1 text-xs rounded border bg-gray-800 text-white border-gray-700 focus:border-blue-500 focus:outline-none ${
              disabled ? 'opacity-50 cursor-not-allowed' : ''
            }`}
          />
          <input
            type="number"
            value={value[1].toFixed(2)}
            onChange={(e) => onChange([value[0], parseFloat(e.target.value) || 0, value[2]])}
            disabled={disabled}
            step={0.01}
            min={0}
            max={1}
            placeholder="G"
            className={`w-full px-2 py-1 text-xs rounded border bg-gray-800 text-white border-gray-700 focus:border-blue-500 focus:outline-none ${
              disabled ? 'opacity-50 cursor-not-allowed' : ''
            }`}
          />
          <input
            type="number"
            value={value[2].toFixed(2)}
            onChange={(e) => onChange([value[0], value[1], parseFloat(e.target.value) || 0])}
            disabled={disabled}
            step={0.01}
            min={0}
            max={1}
            placeholder="B"
            className={`w-full px-2 py-1 text-xs rounded border bg-gray-800 text-white border-gray-700 focus:border-blue-500 focus:outline-none ${
              disabled ? 'opacity-50 cursor-not-allowed' : ''
            }`}
          />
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
        <div className="text-xs font-medium text-gray-400">Translate</div>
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
        <div className="text-xs font-medium text-gray-400">Rotation</div>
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
        <div className="text-xs font-medium text-gray-400">Scale</div>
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
 * Material Properties Component
 */
function MaterialProperties({ instance }: { instance: BitInstance }) {
  const { updateBitMaterial, placedBits } = useAvatarStore()
  const materials = getAllMaterials()
  
  const handleMaterialChange = (materialId: string) => {
    updateBitMaterial(instance.id, materialId)
  }
  
  const handleColorTintChange = (color: [number, number, number]) => {
    const updated = placedBits.map(bit =>
      bit.id === instance.id
        ? { ...bit, material: { ...bit.material, colorTint: color } }
        : bit
    )
    useAvatarStore.setState({ placedBits: updated, isDirty: true })
  }
  
  const handleRoughnessChange = (value: number | null) => {
    const updated = placedBits.map(bit =>
      bit.id === instance.id
        ? { ...bit, material: { ...bit.material, roughnessOverride: value } }
        : bit
    )
    useAvatarStore.setState({ placedBits: updated, isDirty: true })
  }
  
  const handleEmissiveChange = (value: number) => {
    const updated = placedBits.map(bit =>
      bit.id === instance.id
        ? { ...bit, material: { ...bit.material, emissiveIntensity: value } }
        : bit
    )
    useAvatarStore.setState({ placedBits: updated, isDirty: true })
  }
  
  return (
    <PropertySection title="Material" defaultOpen={true}>
      {/* Material Preset */}
      <div className="space-y-2">
        <label className="text-xs text-gray-500">Preset</label>
        <select
          value={instance.material.materialId}
          onChange={(e) => handleMaterialChange(e.target.value)}
          className="w-full px-2 py-1.5 text-sm rounded border bg-gray-800 text-white border-gray-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="default">Default</option>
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
      </div>
      
      {/* Color Tint */}
      <ColorPicker
        label="Color Tint"
        value={instance.material.colorTint}
        onChange={handleColorTintChange}
      />
      
      {/* Roughness Override */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs text-gray-500">Roughness</label>
          <button
            onClick={() => handleRoughnessChange(
              instance.material.roughnessOverride === null ? 0.5 : null
            )}
            className="text-xs text-blue-400 hover:text-blue-300"
          >
            {instance.material.roughnessOverride === null ? 'Override' : 'Reset'}
          </button>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={instance.material.roughnessOverride ?? 0.5}
          onChange={(e) => handleRoughnessChange(parseFloat(e.target.value))}
          disabled={instance.material.roughnessOverride === null}
          className="w-full"
        />
        <div className="text-xs text-gray-500 text-right">
          {instance.material.roughnessOverride?.toFixed(2) ?? 'Default'}
        </div>
      </div>
      
      {/* Emissive Intensity */}
      <div className="space-y-2">
        <label className="text-xs text-gray-500">Emissive</label>
        <input
          type="range"
          min={0}
          max={2}
          step={0.01}
          value={instance.material.emissiveIntensity}
          onChange={(e) => handleEmissiveChange(parseFloat(e.target.value))}
          className="w-full"
        />
        <div className="text-xs text-gray-500 text-right">
          {instance.material.emissiveIntensity.toFixed(2)}
        </div>
      </div>
    </PropertySection>
  )
}

/**
 * Attachment Properties Component
 */
function AttachmentProperties({ instance }: { instance: BitInstance }) {
  const { placedBits } = useAvatarStore()
  const boneNames = getAllBoneNames()
  const bit = getBit(instance.bitId)
  const bone = getBone(instance.jointId)
  
  const handleBoneChange = (newBoneId: string) => {
    const updated = placedBits.map(b =>
      b.id === instance.id
        ? { ...b, jointId: newBoneId, isDirty: true }
        : b
    )
    useAvatarStore.setState({ placedBits: updated, isDirty: true })
  }
  
  return (
    <PropertySection title="Attachment" defaultOpen={false}>
      {/* Bit Type (read-only) */}
      <div className="space-y-2">
        <label className="text-xs text-gray-500">Bit</label>
        <input
          type="text"
          value={bit?.name || 'Unknown'}
          disabled
          className="w-full px-2 py-1.5 text-sm rounded border bg-gray-850 text-gray-400 border-gray-700 cursor-not-allowed"
        />
      </div>
      
      {/* Bone/Joint */}
      <div className="space-y-2">
        <label className="text-xs text-gray-500">Bone</label>
        <select
          value={instance.jointId}
          onChange={(e) => handleBoneChange(e.target.value)}
          className="w-full px-2 py-1.5 text-sm rounded border bg-gray-800 text-white border-gray-700 focus:border-blue-500 focus:outline-none"
        >
          {boneNames.map((boneName) => (
            <option key={boneName} value={boneName}>
              {boneName}
            </option>
          ))}
        </select>
      </div>
      
      {/* Instance ID (read-only) */}
      <div className="space-y-2">
        <label className="text-xs text-gray-500">Instance ID</label>
        <input
          type="text"
          value={instance.id}
          disabled
          className="w-full px-2 py-1.5 text-xs rounded border bg-gray-850 text-gray-400 border-gray-700 cursor-not-allowed font-mono"
        />
      </div>
    </PropertySection>
  )
}

/**
 * Bit Actions Component
 */
function BitActions({ instance }: { instance: BitInstance }) {
  const { removeBit, mirrorBit } = useAvatarStore()
  
  const handleRemove = () => {
    if (confirm('Remove this bit from the avatar?')) {
      removeBit(instance.id)
    }
  }
  
  return (
    <PropertySection title="Actions" defaultOpen={false}>
      <div className="space-y-2">
        <button
          onClick={() => mirrorBit(instance.id, 'leftToRight', true)}
          className="w-full px-3 py-2 text-sm rounded bg-gray-800 hover:bg-gray-700 text-white border border-gray-700 transition-colors"
        >
          Mirror Left → Right
        </button>
        <button
          onClick={() => mirrorBit(instance.id, 'rightToLeft', true)}
          className="w-full px-3 py-2 text-sm rounded bg-gray-800 hover:bg-gray-700 text-white border border-gray-700 transition-colors"
        >
          Mirror Right → Left
        </button>
        <button
          onClick={handleRemove}
          className="w-full px-3 py-2 text-sm rounded bg-red-900/30 hover:bg-red-900/50 text-red-300 border border-red-800 transition-colors"
        >
          Remove Bit
        </button>
      </div>
    </PropertySection>
  )
}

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
    showSkeleton,
    showEnvironment,
    showJointHandles,
    toggleSkeleton,
    toggleEnvironment,
    toggleJointHandles
  } = useAvatarStore()
  
  return (
    <div className="space-y-0">
      <PropertySection title="Avatar Info" defaultOpen={true}>
        {/* Avatar Name */}
        <div className="space-y-2">
          <label className="text-xs text-gray-500">Name</label>
          <input
            type="text"
            value={avatarName}
            onChange={(e) => setAvatarName(e.target.value)}
            className="w-full px-2 py-1.5 text-sm rounded border bg-gray-800 text-white border-gray-700 focus:border-blue-500 focus:outline-none"
            placeholder="Avatar name"
          />
        </div>
        
        {/* Description */}
        <div className="space-y-2">
          <label className="text-xs text-gray-500">Description</label>
          <textarea
            value={avatarMetadata.description}
            onChange={(e) => setAvatarMetadata({ description: e.target.value })}
            className="w-full px-2 py-1.5 text-sm rounded border bg-gray-800 text-white border-gray-700 focus:border-blue-500 focus:outline-none resize-none"
            placeholder="Optional description"
            rows={3}
          />
        </div>
        
        {/* Tags */}
        <div className="space-y-2">
          <label className="text-xs text-gray-500">Tags</label>
          <input
            type="text"
            value={avatarMetadata.tags.join(', ')}
            onChange={(e) => setAvatarMetadata({ 
              tags: e.target.value.split(',').map(t => t.trim()).filter(t => t) 
            })}
            className="w-full px-2 py-1.5 text-sm rounded border bg-gray-800 text-white border-gray-700 focus:border-blue-500 focus:outline-none"
            placeholder="tag1, tag2, tag3"
          />
        </div>
      </PropertySection>
      
      <PropertySection title="Viewport Settings" defaultOpen={true}>
        <div className="space-y-3">
          {/* Skeleton Toggle */}
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs text-gray-400">Show Skeleton</span>
            <input
              type="checkbox"
              checked={showSkeleton}
              onChange={() => toggleSkeleton()}
              className="w-4 h-4 rounded bg-gray-800 border-gray-700 text-blue-600 focus:ring-2 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
            />
          </label>
          
          {/* Environment Toggle */}
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs text-gray-400">Show Environment</span>
            <input
              type="checkbox"
              checked={showEnvironment}
              onChange={() => toggleEnvironment()}
              className="w-4 h-4 rounded bg-gray-800 border-gray-700 text-blue-600 focus:ring-2 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
            />
          </label>
          
          {/* Joint Handles Toggle */}
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs text-gray-400">Show Joint Handles</span>
            <input
              type="checkbox"
              checked={showJointHandles}
              onChange={() => toggleJointHandles()}
              className="w-4 h-4 rounded bg-gray-800 border-gray-700 text-blue-600 focus:ring-2 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
            />
          </label>
        </div>
      </PropertySection>
      
      <PropertySection title="Statistics" defaultOpen={false}>
        <div className="space-y-2 text-xs">
          <div className="flex justify-between text-gray-400">
            <span>Total Bits:</span>
            <span className="text-white">{placedBits.length}</span>
          </div>
          <div className="flex justify-between text-gray-400">
            <span>Unique Bit Types:</span>
            <span className="text-white">{new Set(placedBits.map(b => b.bitId)).size}</span>
          </div>
          <div className="flex justify-between text-gray-400">
            <span>Bones Used:</span>
            <span className="text-white">{new Set(placedBits.map(b => b.jointId)).size}</span>
          </div>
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
    toggleRightProperties,
    showSkeleton,
    showEnvironment,
    showJointHandles,
    toggleSkeleton,
    toggleEnvironment,
    toggleJointHandles
  } = useAvatarStore()
  const selectedInstance = placedBits.find(bit => bit.id === selectedInstanceId)
  
  return (
    <div className="w-80 h-full bg-gray-900 border-l border-gray-800 flex flex-col overflow-hidden">
      {/* Minimal Header */}
      <div className="px-3 py-2 border-b border-gray-800 flex-shrink-0 flex items-center justify-between">
        <div className="text-xs font-medium text-gray-500 uppercase tracking-wide">Properties</div>
        <button
          onClick={toggleRightProperties}
          className="p-1 hover:bg-gray-800 rounded"
          title="Collapse Properties"
        >
          <ChevronDown className="w-4 h-4 text-gray-500" />
        </button>
      </div>
      
      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {selectedInstance ? (
          // Bit Properties
          <div>
            {/* Bit Header */}
            <div className="px-3 py-3 bg-gray-800/50 border-b border-gray-800">
              <div className="text-sm font-medium text-white">
                {getBit(selectedInstance.bitId)?.name || 'Unknown Bit'}
              </div>
              <div className="text-xs text-gray-500 mt-1">
                {getBone(selectedInstance.jointId)?.name || 'Unknown Bone'}
              </div>
            </div>
            
            {/* Properties Sections */}
            <TransformProperties instance={selectedInstance} />
            <MaterialProperties instance={selectedInstance} />
            <AttachmentProperties instance={selectedInstance} />
            <BitActions instance={selectedInstance} />
          </div>
        ) : (
          // No Bit Selected - Show Avatar Properties
          <div>
            {/* Avatar Header */}
            <div className="px-3 py-3 bg-gray-800/50 border-b border-gray-800">
              <div className="text-sm font-medium text-white">Avatar</div>
              <div className="text-xs text-gray-500 mt-1">Global properties</div>
            </div>
            
            <AvatarProperties />
          </div>
        )}
      </div>
    </div>
  )
}
