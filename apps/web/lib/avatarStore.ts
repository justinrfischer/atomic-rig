/**
 * Avatar Store - Zustand state management for bit placement
 * 
 * Manages placed bits, placement mode, and avatar state
 */

import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'

/**
 * BitInstance - A bit placed on the avatar at a specific joint
 */
export interface BitInstance {
  id: string              // Unique instance ID (UUID)
  bitId: string          // Reference to BitDefinition.id in catalog
  jointId: string        // Joint this bit is attached to
  materialId: string     // Material override ID ('default' for original)
  scale: number          // Scale multiplier (1.0 = original size)
  rotation: [number, number, number]  // Additional rotation offset (radians)
}

/**
 * Avatar Store State
 */
interface AvatarStore {
  // State
  placedBits: BitInstance[]           // All bits placed on the avatar
  selectedBitId: string | null        // Bit selected for placement mode (null = not in placement mode)
  selectedInstanceId: string | null   // Instance ID of currently selected placed bit in UI
  hoveredJointId: string | null       // Joint currently hovered (for visual feedback)
  
  // Actions - Placement Mode
  selectBitForPlacement: (bitId: string) => void
  cancelPlacement: () => void
  
  // Actions - Bit Management
  placeBit: (bitId: string, jointId: string) => void
  removeBit: (instanceId: string) => void
  updateBitMaterial: (instanceId: string, materialId: string) => void
  updateBitScale: (instanceId: string, scale: number) => void
  updateBitRotation: (instanceId: string, rotation: [number, number, number]) => void
  
  // Actions - Selection
  selectInstance: (instanceId: string | null) => void
  setHoveredJoint: (jointId: string | null) => void
  
  // Utilities
  getBitsByJoint: (jointId: string) => BitInstance[]
  clearAvatar: () => void
}

/**
 * Create Avatar Store
 */
export const useAvatarStore = create<AvatarStore>((set, get) => ({
  // Initial State
  placedBits: [],
  selectedBitId: null,
  selectedInstanceId: null,
  hoveredJointId: null,
  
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
      materialId: 'default',
      scale: 1.0,
      rotation: [0, 0, 0]
    }
    
    set((state) => ({
      placedBits: [...state.placedBits, newInstance],
      selectedBitId: null,  // Exit placement mode
      selectedInstanceId: newInstance.id,  // Select the newly placed bit
      hoveredJointId: null
    }))
  },
  
  removeBit: (instanceId) => {
    set((state) => ({
      placedBits: state.placedBits.filter(bit => bit.id !== instanceId),
      selectedInstanceId: state.selectedInstanceId === instanceId ? null : state.selectedInstanceId
    }))
  },
  
  updateBitMaterial: (instanceId, materialId) => {
    set((state) => ({
      placedBits: state.placedBits.map(bit =>
        bit.id === instanceId ? { ...bit, materialId } : bit
      )
    }))
  },
  
  updateBitScale: (instanceId, scale) => {
    set((state) => ({
      placedBits: state.placedBits.map(bit =>
        bit.id === instanceId ? { ...bit, scale } : bit
      )
    }))
  },
  
  updateBitRotation: (instanceId, rotation) => {
    set((state) => ({
      placedBits: state.placedBits.map(bit =>
        bit.id === instanceId ? { ...bit, rotation } : bit
      )
    }))
  },
  
  // Selection Actions
  selectInstance: (instanceId) => {
    set({ selectedInstanceId: instanceId, selectedBitId: null })
  },
  
  setHoveredJoint: (jointId) => {
    set({ hoveredJointId: jointId })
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
      hoveredJointId: null
    })
  }
}))
