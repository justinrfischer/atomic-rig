/**
 * Avatar Store - Zustand state management for bit placement
 * 
 * Manages placed bits, placement mode, and avatar state
 */

import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import { type AvatarMetadata, createDefaultMetadata } from './avatarSchema'
import { 
  createHistoryManager, 
  recordAction, 
  undo, 
  redo, 
  canUndo, 
  canRedo,
  clearHistory,
  type HistoryState,
  type HistoryActionType
} from './historyManager'

/**
 * Transform - Position, rotation, and scale for a bit instance
 * Runtime format (matches schema for consistency)
 */
export interface Transform {
  position: [number, number, number] // X, Y, Z position (derived from bone position, customizable)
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
 * BitInstance - A bit placed on the avatar at a specific bone
 * Runtime format (used by Zustand store)
 * 
 * Note: This now matches the schema format for easier serialization
 */
export interface BitInstance {
  id: string              // Unique instance ID (UUID)
  bitId: string          // Reference to BitDefinition.id in catalog
  jointId: string        // Bone name this bit is attached to (kept as 'jointId' for schema compatibility)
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
  hoveredJointId: string | null       // Bone name currently hovered (for visual feedback)
  transformMode: TransformMode        // Current transform control mode
  
  // Avatar-Level State (NEW for Phase 2)
  avatarId: string | null              // Current avatar ID (UUID)
  avatarName: string                   // Avatar name
  avatarMetadata: AvatarMetadata       // Tags, description, thumbnail, etc.
  isDirty: boolean                     // Has unsaved changes
  lastSaved: string | null             // ISO 8601 timestamp of last save
  createdDate: string | null           // ISO 8601 timestamp of creation
  
  // History State (NEW for undo/redo)
  history: HistoryState                // Undo/redo history manager
  
  // Transform State (NEW for batched history recording)
  isTransforming: boolean              // Currently dragging transform controls
  beforeTransformState: BitInstance[] | null  // State snapshot before transform started
  
  // Actions - Placement Mode
  selectBitForPlacement: (bitId: string) => void
  cancelPlacement: () => void
  
  // Actions - Bit Management
  placeBit: (bitId: string, jointId: string) => void  // jointId is actually bone name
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
  setHoveredJoint: (jointId: string | null) => void  // jointId is actually bone name
  setTransformMode: (mode: TransformMode) => void
  
  // Actions - History (NEW for undo/redo)
  undo: () => void
  redo: () => void
  canUndo: () => boolean
  canRedo: () => boolean
  
  // Actions - Transform State (NEW for batched history)
  startTransform: () => void
  endTransform: () => void
  
  // Utilities
  getBitsByJoint: (jointId: string) => BitInstance[]  // jointId is actually bone name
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
  
  // Initial History State
  history: createHistoryManager(),
  
  // Initial Transform State
  isTransforming: false,
  beforeTransformState: null,
  
  // Placement Mode Actions
  selectBitForPlacement: (bitId) => {
    set({ selectedBitId: bitId, selectedInstanceId: null })
  },
  
  cancelPlacement: () => {
    set({ selectedBitId: null, hoveredJointId: null })
  },
  
  // Bit Management Actions
  placeBit: (bitId, jointId) => {
    const state = get()
    const beforeState = state.placedBits
    
    console.log('[PLACE_BIT] Before placing:', {
      bitId,
      jointId,
      currentBitsCount: beforeState.length,
      currentBitIds: beforeState.map(b => b.id)
    })
    
    const newInstance: BitInstance = {
      id: uuidv4(),
      bitId,
      jointId,
      transform: {
        position: [0, 0, 0],  // Will be calculated from bone position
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
    
    const afterState = [...beforeState, newInstance]
    
    console.log('[PLACE_BIT] After placing:', {
      newInstanceId: newInstance.id,
      afterBitsCount: afterState.length,
      afterBitIds: afterState.map(b => b.id)
    })
    
    set((state) => ({
      placedBits: afterState,
      selectedBitId: null,  // Exit placement mode
      selectedInstanceId: newInstance.id,  // Select the newly placed bit
      hoveredJointId: null,
      isDirty: true,  // Mark as dirty
      history: recordAction(
        state.history,
        'placeBit',
        beforeState,
        afterState,
        `Placed bit "${bitId}" on bone "${jointId}"`
      )
    }))
  },
  
  removeBit: (instanceId) => {
    const state = get()
    const beforeState = state.placedBits
    const afterState = beforeState.filter(bit => bit.id !== instanceId)
    const removedBit = beforeState.find(bit => bit.id === instanceId)
    
    set((state) => ({
      placedBits: afterState,
      selectedInstanceId: state.selectedInstanceId === instanceId ? null : state.selectedInstanceId,
      isDirty: true,  // Mark as dirty
      history: recordAction(
        state.history,
        'removeBit',
        beforeState,
        afterState,
        `Removed bit "${removedBit?.bitId || 'unknown'}"`
      )
    }))
  },
  
  updateBitMaterial: (instanceId, materialId) => {
    const state = get()
    const beforeState = state.placedBits
    const afterState = beforeState.map(bit =>
      bit.id === instanceId 
        ? { ...bit, material: { ...bit.material, materialId } }
        : bit
    )
    
    set((state) => ({
      placedBits: afterState,
      isDirty: true,  // Mark as dirty
      history: recordAction(
        state.history,
        'updateMaterial',
        beforeState,
        afterState,
        `Changed material to "${materialId}"`
      )
    }))
  },
  
  updateBitPosition: (instanceId, position) => {
    const state = get()
    const beforeState = state.placedBits
    const afterState = beforeState.map(bit =>
      bit.id === instanceId 
        ? { ...bit, transform: { ...bit.transform, position } }
        : bit
    )
    
    set({
      placedBits: afterState,
      isDirty: true
    })
  },
  
  updateBitScale: (instanceId, scale) => {
    const state = get()
    const beforeState = state.placedBits
    const afterState = beforeState.map(bit =>
      bit.id === instanceId 
        ? { ...bit, transform: { ...bit.transform, scale } }
        : bit
    )
    
    set({
      placedBits: afterState,
      isDirty: true
    })
  },
  
  updateBitRotation: (instanceId, rotation) => {
    const state = get()
    const beforeState = state.placedBits
    const afterState = beforeState.map(bit =>
      bit.id === instanceId 
        ? { ...bit, transform: { ...bit.transform, rotation } }
        : bit
    )
    
    set({
      placedBits: afterState,
      isDirty: true
    })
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
      createdDate: new Date().toISOString(),
      history: createHistoryManager(),  // Reset history
      isTransforming: false,
      beforeTransformState: null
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
      createdDate: avatar.createdDate,
      history: createHistoryManager(),  // Reset history on load
      isTransforming: false,
      beforeTransformState: null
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
  
  // History Actions
  undo: () => {
    const state = get()
    console.log('[UNDO] Called. History state:', { 
      undoStackSize: state.history.undoStack.length,
      redoStackSize: state.history.redoStack.length,
      currentBitsCount: state.placedBits.length,
      lastHistoryEntry: state.history.undoStack[state.history.undoStack.length - 1]
    })
    const { history: newHistory, stateToRestore } = undo(state.history)
    
    if (stateToRestore !== null) {
      console.log('[UNDO] Restoring state:', {
        oldBitsCount: state.placedBits.length,
        newBitsCount: stateToRestore.length,
        oldBitIds: state.placedBits.map(b => b.id),
        newBitIds: stateToRestore.map(b => b.id)
      })
      set({
        placedBits: stateToRestore,
        history: newHistory,
        isDirty: true
      })
    } else {
      console.log('[UNDO] Nothing to undo')
    }
  },
  
  redo: () => {
    const state = get()
    console.log('[REDO] Called. History state:', { 
      undoStackSize: state.history.undoStack.length,
      redoStackSize: state.history.redoStack.length,
      currentBitsCount: state.placedBits.length
    })
    const { history: newHistory, stateToRestore } = redo(state.history)
    
    if (stateToRestore !== null) {
      console.log('[REDO] Restoring state:', {
        oldBitsCount: state.placedBits.length,
        newBitsCount: stateToRestore.length
      })
      set({
        placedBits: stateToRestore,
        history: newHistory,
        isDirty: true
      })
    } else {
      console.log('[REDO] Nothing to redo')
    }
  },
  
  canUndo: () => {
    return canUndo(get().history)
  },
  
  canRedo: () => {
    return canRedo(get().history)
  },
  
  // Transform State Actions
  startTransform: () => {
    const state = get()
    console.log('[TRANSFORM] Started - capturing before state')
    set({
      isTransforming: true,
      beforeTransformState: JSON.parse(JSON.stringify(state.placedBits)) // Deep clone
    })
  },
  
  endTransform: () => {
    const state = get()
    if (!state.isTransforming || !state.beforeTransformState) {
      console.log('[TRANSFORM] Ended but no before state')
      return
    }
    
    const beforeState = state.beforeTransformState
    const afterState = state.placedBits
    
    // Only record if state actually changed
    const hasChanged = JSON.stringify(beforeState) !== JSON.stringify(afterState)
    
    console.log('[TRANSFORM] Ended:', {
      hasChanged,
      beforeCount: beforeState.length,
      afterCount: afterState.length
    })
    
    if (hasChanged) {
      set((state) => ({
        isTransforming: false,
        beforeTransformState: null,
        history: recordAction(
          state.history,
          'updatePosition', // Generic transform type
          beforeState,
          afterState,
          'Transform bit'
        )
      }))
    } else {
      set({
        isTransforming: false,
        beforeTransformState: null
      })
    }
  },
  
  // Utility Actions
  getBitsByJoint: (jointId) => {
    return get().placedBits.filter(bit => bit.jointId === jointId)
  },
  
  clearAvatar: () => {
    const state = get()
    const beforeState = state.placedBits
    const afterState: BitInstance[] = []
    
    set((state) => ({
      placedBits: afterState,
      selectedBitId: null,
      selectedInstanceId: null,
      hoveredJointId: null,
      isDirty: true,  // Mark as dirty since we're clearing
      history: recordAction(
        state.history,
        'removeBit',
        beforeState,
        afterState,
        'Cleared all bits'
      )
    }))
  }
}))
