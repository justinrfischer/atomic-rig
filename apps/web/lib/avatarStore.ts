/**
 * Avatar Store - Zustand state management for bit placement
 * 
 * Manages placed bits, placement mode, and avatar state
 */

import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import { type AvatarMetadata, createDefaultMetadata } from './avatarSchema'

/**
 * Transform - Position, rotation, and scale for a bit instance
 * Runtime format (matches schema for consistency)
 */
export interface Transform {
  position: [number, number, number] // X, Y, Z position (currently derived from joint, will be customizable)
  rotation: [number, number, number] // X, Y, Z rotation in radians
  scale: [number, number, number]    // X, Y, Z scale multipliers
}

/**
 * Material - Material properties for a bit instance
 * Runtime format (matches schema for consistency)
 */
export interface Material {
  materialId: string                      // Material preset ID from catalog
  colorTint: [number, number, number]     // RGB color tint (0-1 range)
  roughnessOverride: number | null        // Roughness override (0-1), null = use preset
  emissiveIntensity: number               // Emissive glow intensity (0+)
}

/**
 * BitInstance - A bit placed on the avatar at a specific joint
 * Runtime format (used by Zustand store)
 * 
 * Note: This now matches the schema format for easier serialization
 */
export interface BitInstance {
  id: string              // Unique instance ID (UUID)
  bitId: string          // Reference to BitDefinition.id in catalog
  jointId: string        // Joint this bit is attached to
  transform: Transform   // Position, rotation, scale
  material: Material     // Material properties and overrides
}

/**
 * Transform Mode - Type of transform operation
 */
export type TransformMode = 'translate' | 'rotate' | 'scale'

/**
 * Avatar Store State
 */
interface AvatarStore {
  // Bit Placement State
  placedBits: BitInstance[]           // All bits placed on the avatar
  selectedBitId: string | null        // Bit selected for placement mode (null = not in placement mode)
  selectedInstanceId: string | null   // Instance ID of currently selected placed bit in UI
  hoveredJointId: string | null       // Joint currently hovered (for visual feedback)
  transformMode: TransformMode        // Current transform control mode
  
  // Avatar-Level State (NEW for Phase 2)
  avatarId: string | null              // Current avatar ID (UUID)
  avatarName: string                   // Avatar name
  avatarMetadata: AvatarMetadata       // Tags, description, thumbnail, etc.
  isDirty: boolean                     // Has unsaved changes
  lastSaved: string | null             // ISO 8601 timestamp of last save
  createdDate: string | null           // ISO 8601 timestamp of creation
  
  // Actions - Placement Mode
  selectBitForPlacement: (bitId: string) => void
  cancelPlacement: () => void
  
  // Actions - Bit Management
  placeBit: (bitId: string, jointId: string) => void
  removeBit: (instanceId: string) => void
  updateBitMaterial: (instanceId: string, materialId: string) => void
  updateBitPosition: (instanceId: string, position: [number, number, number]) => void
  updateBitScale: (instanceId: string, scale: [number, number, number]) => void
  updateBitRotation: (instanceId: string, rotation: [number, number, number]) => void
  
  // Actions - Avatar Management (NEW for Phase 2)
  setAvatarName: (name: string) => void
  setAvatarMetadata: (metadata: Partial<AvatarMetadata>) => void
  markDirty: () => void
  markSaved: () => void
  newAvatar: () => void                // Reset to blank state
  loadAvatar: (avatar: { bits?: BitInstance[], avatarId: string, name: string, metadata?: AvatarMetadata, lastModified: string, createdDate: string }) => void
  
  // Actions - Selection
  selectInstance: (instanceId: string | null) => void
  setHoveredJoint: (jointId: string | null) => void
  setTransformMode: (mode: TransformMode) => void
  
  // Utilities
  getBitsByJoint: (jointId: string) => BitInstance[]
  clearAvatar: () => void
}

/**
 * Create Avatar Store
 */
export const useAvatarStore = create<AvatarStore>((set, get) => ({
  // Initial Bit Placement State
  placedBits: [],
  selectedBitId: null,
  selectedInstanceId: null,
  hoveredJointId: null,
  transformMode: 'translate',
  
  // Initial Avatar-Level State
  avatarId: uuidv4(),
  avatarName: 'Untitled Avatar',
  avatarMetadata: createDefaultMetadata(),
  isDirty: false,
  lastSaved: null,
  createdDate: new Date().toISOString(),
  
  // Placement Mode Actions
  selectBitForPlacement: (bitId) => {
    set({ selectedBitId: bitId, selectedInstanceId: null })
  },
  
  cancelPlacement: () => {
    set({ selectedBitId: null, hoveredJointId: null })
  },
  
  // Bit Management Actions
  placeBit: (bitId, jointId) => {
    const newInstance: BitInstance = {
      id: uuidv4(),
      bitId,
      jointId,
      transform: {
        position: [0, 0, 0],  // Will be calculated from joint position
        rotation: [0, 0, 0],
        scale: [1.0, 1.0, 1.0]
      },
      material: {
        materialId: 'default',
        colorTint: [1.0, 1.0, 1.0],
        roughnessOverride: null,
        emissiveIntensity: 0.0
      }
    }
    
    set((state) => ({
      placedBits: [...state.placedBits, newInstance],
      selectedBitId: null,  // Exit placement mode
      selectedInstanceId: newInstance.id,  // Select the newly placed bit
      hoveredJointId: null,
      isDirty: true  // Mark as dirty
    }))
  },
  
  removeBit: (instanceId) => {
    set((state) => ({
      placedBits: state.placedBits.filter(bit => bit.id !== instanceId),
      selectedInstanceId: state.selectedInstanceId === instanceId ? null : state.selectedInstanceId,
      isDirty: true  // Mark as dirty
    }))
  },
  
  updateBitMaterial: (instanceId, materialId) => {
    set((state) => ({
      placedBits: state.placedBits.map(bit =>
        bit.id === instanceId 
          ? { ...bit, material: { ...bit.material, materialId } }
          : bit
      ),
      isDirty: true  // Mark as dirty
    }))
  },
  
  updateBitPosition: (instanceId, position) => {
    set((state) => ({
      placedBits: state.placedBits.map(bit =>
        bit.id === instanceId 
          ? { ...bit, transform: { ...bit.transform, position } }
          : bit
      ),
      isDirty: true  // Mark as dirty
    }))
  },
  
  updateBitScale: (instanceId, scale) => {
    set((state) => ({
      placedBits: state.placedBits.map(bit =>
        bit.id === instanceId 
          ? { ...bit, transform: { ...bit.transform, scale } }
          : bit
      ),
      isDirty: true  // Mark as dirty
    }))
  },
  
  updateBitRotation: (instanceId, rotation) => {
    set((state) => ({
      placedBits: state.placedBits.map(bit =>
        bit.id === instanceId 
          ? { ...bit, transform: { ...bit.transform, rotation } }
          : bit
      ),
      isDirty: true  // Mark as dirty
    }))
  },
  
  // Avatar Management Actions
  setAvatarName: (name) => {
    set({ 
      avatarName: name,
      isDirty: true
    })
  },
  
  setAvatarMetadata: (metadata) => {
    set((state) => ({
      avatarMetadata: { ...state.avatarMetadata, ...metadata },
      isDirty: true
    }))
  },
  
  markDirty: () => {
    set({ isDirty: true })
  },
  
  markSaved: () => {
    set({ 
      isDirty: false,
      lastSaved: new Date().toISOString()
    })
  },
  
  newAvatar: () => {
    set({
      placedBits: [],
      selectedBitId: null,
      selectedInstanceId: null,
      hoveredJointId: null,
      avatarId: uuidv4(),
      avatarName: 'Untitled Avatar',
      avatarMetadata: createDefaultMetadata(),
      isDirty: false,
      lastSaved: null,
      createdDate: new Date().toISOString()
    })
  },
  
  loadAvatar: (avatar) => {
    set({
      placedBits: avatar.bits || [],
      selectedBitId: null,
      selectedInstanceId: null,
      hoveredJointId: null,
      avatarId: avatar.avatarId,
      avatarName: avatar.name,
      avatarMetadata: avatar.metadata || createDefaultMetadata(),
      isDirty: false,
      lastSaved: avatar.lastModified,
      createdDate: avatar.createdDate
    })
  },
  
  // Selection Actions
  selectInstance: (instanceId) => {
    set({ selectedInstanceId: instanceId, selectedBitId: null })
  },
  
  setHoveredJoint: (jointId) => {
    set({ hoveredJointId: jointId })
  },
  
  setTransformMode: (mode) => {
    set({ transformMode: mode })
  },
  
  // Utility Actions
  getBitsByJoint: (jointId) => {
    return get().placedBits.filter(bit => bit.jointId === jointId)
  },
  
  clearAvatar: () => {
    set({
      placedBits: [],
      selectedBitId: null,
      selectedInstanceId: null,
      hoveredJointId: null,
      isDirty: true  // Mark as dirty since we're clearing
    })
  }
}))
