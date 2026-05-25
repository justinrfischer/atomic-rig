/**
 * Avatar Store - Zustand state management for bit placement
 * 
 * Manages placed bits, placement mode, and avatar state
 */

import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import * as THREE from 'three'
import { type AvatarMetadata, type AppliedCollectionRef, createDefaultMetadata } from './avatarSchema'
import { type MaterialChannels, type SavedMaterial, defaultChannels } from './materialTypes'
import { getBone, getBoneObject } from './skeleton'
import { getBit } from './bitCatalog'
import { swapBoneName, mirrorBitData, getBoneSubtree, type MirrorDirection } from './mirrorUtils'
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
 * Material - alias for the full PBR MaterialChannels type.
 * Kept for backwards-compatibility with existing code that imports Material from here.
 */
export type Material = MaterialChannels
export type { MaterialChannels, SavedMaterial }

/**
 * BitInstance - A bit placed on the avatar at a specific bone
 * Runtime format (used by Zustand store)
 */
export interface BitInstance {
  id: string              // Unique instance ID (UUID)
  bitId: string          // Reference to BitDefinition.id in catalog
  jointId: string        // Bone name this bit is attached to (kept as 'jointId' for schema compatibility)
  transform: Transform   // Position, rotation, scale
  material: MaterialChannels  // Full PBR material channels
  sourceCollectionId?: string // ID of the BitCollection this bit came from (if any)
  isDirty?: boolean      // Tracks if bit needs transform recalculation: true for new/modified bits, false/undefined for loaded bits
  metadata?: {           // Optional metadata for auto-positioning
    jointWorldPosition?: [number, number, number]  // World position of the joint this bit is attached to
    averageChildPosition?: [number, number, number] | null  // Average world position of child joints
  }
  // Marketplace trial fields
  marketplaceItemId?: string  // References marketplace_items.id — set when bit was added from the Store tab
  isPurchased?: boolean       // Whether this marketplace bit has been paid for (false = trial, true = purchased)
  marketplaceTitle?: string   // Snapshot of listing title for display in the purchase gate modal
  marketplacePriceUsd?: number // Snapshot of listing price for display in the purchase gate modal
  marketplacePreviewImage?: string // Snapshot of listing preview image for display
  materialLoadedFromGlb?: boolean  // true after first GLB read; prevents re-fetch on re-select
}

/**
 * Transform Mode - Type of transform operation
 */
export type TransformMode = 'translate' | 'rotate' | 'scale'

/**
 * Outliner View Mode - Hierarchy display mode
 */
export type OutlinerViewMode = 'flat' | 'hierarchy'

/**
 * Scene Object Type - For outliner hierarchy
 */
export type SceneObjectType = 'scene' | 'avatar' | 'bone' | 'bit' | 'collection'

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
  
  // Drag-and-drop State
  isDraggingBit: boolean               // Whether a bit is being dragged from the library
  draggingBitId: string | null         // ID of the bit being dragged
  dragHoveredBone: string | null       // Bone currently hovered during drag
  
  // Outliner State (NEW for scene hierarchy)
  outlinerViewMode: OutlinerViewMode  // Flat or grouped hierarchy view
  hiddenObjects: Set<string>          // Set of hidden object IDs (bits/bones)
  lockedObjects: Set<string>          // Set of locked object IDs (bits/bones)
  selectedObjectId: string | null     // Currently selected object in outliner (can be bit, bone, or avatar)
  selectedObjectType: SceneObjectType | null  // Type of selected object
  
  // Panel State
  leftPanelCollapsed: boolean         // Left sidebar (bit library) collapsed state
  rightOutlinerCollapsed: boolean     // Right outliner panel collapsed state
  rightPropertiesCollapsed: boolean   // Right properties panel collapsed state
  bottomPanelCollapsed: boolean       // Bottom animation panel collapsed state
  rightPanelSplitRatio: number        // Split ratio between outliner (top) and properties (bottom), 0-1
  
  // Viewport Settings
  showSkeletonHelpers: boolean         // Show/hide skeleton helper meshes (bone cylinders + joint spheres)
  showEnvironment: boolean            // Show/hide environment (splat) in viewport
  studioBaseColor: string             // HSL base color for studio environment; drives full palette
  showJointHandles: boolean           // Show/hide joint selection handles
  showGrid: boolean                   // Show/hide ground plane grid
  backgroundColor: string              // Viewport clear color, persisted to localStorage

  // Splat Transform Settings
  splatPosition: [number, number, number]
  splatRotation: [number, number, number]
  splatScale: number
  splatVisible: boolean
  setSplatPosition: (pos: [number, number, number]) => void
  setSplatRotation: (rot: [number, number, number]) => void
  setSplatScale: (scale: number) => void
  setSplatVisible: (visible: boolean) => void
  resetSplat: () => void
  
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
  /** Batch update position+rotation+scale in a single store write (prevents 3× re-renders per drag frame). */
  updateBitTransform: (instanceId: string, position: [number, number, number], rotation: [number, number, number], scale: [number, number, number]) => void
  /** Re-parent a bit to a new bone, preserving its world-space position/rotation/scale. */
  changeBitJoint: (instanceId: string, newJointId: string) => void
  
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
  
  // Actions - Outliner (NEW for scene hierarchy)
  setOutlinerViewMode: (mode: OutlinerViewMode) => void
  toggleObjectVisibility: (objectId: string) => void
  toggleObjectLock: (objectId: string) => void
  setSelectedObject: (objectId: string | null, objectType: SceneObjectType | null) => void
  isObjectHidden: (objectId: string) => boolean
  isObjectLocked: (objectId: string) => boolean
  
  // Actions - Panel Collapse
  toggleLeftPanel: () => void
  toggleRightOutliner: () => void
  toggleRightProperties: () => void
  toggleBottomPanel: () => void
  setRightPanelSplitRatio: (ratio: number) => void
  
  // Actions - Viewport Settings
  toggleSkeletonHelpers: () => void
  toggleEnvironment: () => void
  setStudioBaseColor: (color: string) => void
  toggleJointHandles: () => void
  toggleGrid: () => void
  setBackgroundColor: (color: string) => void
  
  // Actions - Drag-and-Drop
  startDraggingBit: (bitId: string) => void
  stopDraggingBit: () => void
  setDragHoveredBone: (boneName: string | null) => void
  
  // Actions - History (NEW for undo/redo)
  undo: () => void
  redo: () => void
  canUndo: () => boolean
  canRedo: () => boolean
  
  // Actions - Transform State (NEW for batched history)
  startTransform: () => void
  endTransform: () => void
  
  // Marketplace trial actions
  pendingMarketplaceContext: { itemId: string; title: string; priceUsd: number; previewImage?: string } | null
  selectBitForPlacementFromStore: (bitId: string, ctx: { itemId: string; title: string; priceUsd: number; previewImage?: string }) => void
  markMarketplaceBitsPurchased: (itemIds: string[]) => void
  getUnpurchasedMarketplaceBits: () => BitInstance[]

  // Utilities
  getBitsByJoint: (jointId: string) => BitInstance[]  // jointId is actually bone name
  clearAvatar: () => void
  
  // Actions - Mirror (NEW)
  mirrorBit: (bitId: string, direction: 'leftToRight' | 'rightToLeft', duplicate?: boolean) => void
  mirrorAllBits: (direction: 'leftToRight' | 'rightToLeft', duplicate?: boolean, onlyExisting?: boolean) => void
  
  // Actions - Duplicate (NEW)
  duplicateBit: (bitId: string) => void
  
  // Actions - Bit Collections
  applyBitCollection: (bits: import('./avatarSchema').BitInstanceSchema[], conflictMode: 'add' | 'replace', sourceCollectionId?: string, collectionRef?: AppliedCollectionRef) => string[]
  acceptCollectionUpdate: (collectionId: string, newBits: import('./avatarSchema').BitInstanceSchema[], newRef: AppliedCollectionRef) => string[]
  selectedInstanceIds: Set<string>
  setSelectedInstanceIds: (ids: Set<string>) => void
  toggleInstanceSelection: (instanceId: string) => void
  selectBitsByBoneSubtree: (rootBone: string) => void
  collectionConflictPreference: 'add' | 'replace' | null  // Remembered preference for session
  setCollectionConflictPreference: (pref: 'add' | 'replace' | null) => void

  // Applied Collections — persistent refs for update tracking
  appliedCollections: AppliedCollectionRef[]
  setAppliedCollections: (refs: AppliedCollectionRef[]) => void

  // ── Saved Materials ───────────────────────────────────────────────────────
  savedMaterials: SavedMaterial[]

  // Actions - Material Channels (new full PBR editor)
  /** Update one or more channel overrides on a single bit instance */
  updateBitMaterialChannels: (instanceId: string, channels: Partial<MaterialChannels>) => void
  /** Initialize a bit instance's material from its GLB; sets materialLoadedFromGlb flag. Does not create an undo entry. */
  setBitMaterialFromGlb: (instanceId: string, channels: MaterialChannels) => void
  /** Save current channels as a named material; returns new id */
  saveCustomMaterial: (name: string, channels: MaterialChannels) => string
  /** Delete a saved material by id */
  deleteCustomMaterial: (id: string) => void
  /** Apply a saved material to a bit instance */
  applyCustomMaterial: (instanceId: string, savedId: string) => void

  // ── Live Scene Stats ──────────────────────────────────────────────────────
  /** Total vertex count across all loaded bit meshes (updated by VertexCountTracker inside Canvas) */
  vertexCount: number
  setVertexCount: (count: number) => void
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
  
  // Drag-and-drop State
  isDraggingBit: false,
  draggingBitId: null,
  dragHoveredBone: null,
  
  // Initial Outliner State
  outlinerViewMode: 'hierarchy',
  hiddenObjects: new Set(),
  lockedObjects: new Set(),
  selectedObjectId: null,
  selectedObjectType: null,
  
  // Initial Panel Collapse State
  leftPanelCollapsed: false,
  rightOutlinerCollapsed: false,
  rightPropertiesCollapsed: false,
  bottomPanelCollapsed: true,  // Animation panel collapsed by default
  rightPanelSplitRatio: 0.5,   // 50/50 split by default
  
  // Initial Viewport Settings
  showSkeletonHelpers: true,
  showEnvironment: typeof window !== 'undefined'
    ? localStorage.getItem('showEnvironment') !== 'false'
    : true,
  studioBaseColor: typeof window !== 'undefined' && localStorage.getItem('studioBaseColor')
    ? localStorage.getItem('studioBaseColor')!
    : '#e0e0e0',
  showJointHandles: true,
  showGrid: false,
  backgroundColor: typeof window !== 'undefined' && localStorage.getItem('backgroundColor')
    ? localStorage.getItem('backgroundColor')!
    : '#e8eef8',

  // Initial Splat Transform Settings (persisted to localStorage)
  splatPosition: typeof window !== 'undefined' && localStorage.getItem('splatPosition')
    ? (JSON.parse(localStorage.getItem('splatPosition')!) as [number, number, number])
    : [0, 0, 0],
  splatRotation: typeof window !== 'undefined' && localStorage.getItem('splatRotation')
    ? (JSON.parse(localStorage.getItem('splatRotation')!) as [number, number, number])
    : [0, 0, 0],
  splatScale: typeof window !== 'undefined' && localStorage.getItem('splatScale') !== null
    ? parseFloat(localStorage.getItem('splatScale')!)
    : 1,
  splatVisible: typeof window !== 'undefined' && localStorage.getItem('splatVisible') !== null
    ? localStorage.getItem('splatVisible') === 'true'
    : true,
  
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
  
  // Initial Bit Collection State
  selectedInstanceIds: new Set<string>(),
  collectionConflictPreference: null,
  appliedCollections: [],

  // Initial Marketplace Context State
  pendingMarketplaceContext: null,

  // Initial Saved Materials State
  savedMaterials: [],

  // Initial Live Scene Stats
  vertexCount: 0,
  setVertexCount: (count) => set({ vertexCount: count }),

  // Placement Mode Actions
  selectBitForPlacement: (bitId) => {
    set({ selectedBitId: bitId, selectedInstanceId: null, pendingMarketplaceContext: null })
  },

  selectBitForPlacementFromStore: (bitId, ctx) => {
    set({ selectedBitId: bitId, selectedInstanceId: null, pendingMarketplaceContext: ctx })
  },

  markMarketplaceBitsPurchased: (itemIds) => {
    set((state) => ({
      placedBits: state.placedBits.map(bit =>
        bit.marketplaceItemId && itemIds.includes(bit.marketplaceItemId)
          ? { ...bit, isPurchased: true }
          : bit
      )
    }))
  },

  getUnpurchasedMarketplaceBits: () => {
    return get().placedBits.filter(b => b.marketplaceItemId && !b.isPurchased)
  },

  cancelPlacement: () => {
    set({ selectedBitId: null, hoveredJointId: null, pendingMarketplaceContext: null })
  },
  
  // Bit Management Actions
  placeBit: (bitId, jointId) => {
    const state = get()
    const beforeState = state.placedBits
    
    // Get bone data for intelligent placement
    const bone = getBone(jointId)
    const boneObj = getBoneObject(jointId)
    
    // Use live Three.js bone world positions (not static skeleton data)
    // This ensures accuracy even if the skeleton has been transformed
    let jointWorldPosition: [number, number, number] = [0, 0, 0]
    let averageChildPosition: [number, number, number] | null = null
    
    if (boneObj && bone && bone.children.length > 0) {
      // Get joint's actual world position from Three.js object
      const jointPos = new THREE.Vector3()
      boneObj.updateMatrixWorld(true)
      boneObj.getWorldPosition(jointPos)
      jointWorldPosition = [jointPos.x, jointPos.y, jointPos.z]
      
      // Get all child bone world positions from live Three.js objects
      const childPositions: THREE.Vector3[] = []
      
      bone.children.forEach(childName => {
        const childBoneObj = getBoneObject(childName)
        if (childBoneObj) {
          const childWorldPos = new THREE.Vector3()
          childBoneObj.getWorldPosition(childWorldPos)
          childPositions.push(childWorldPos)
        }
      })
      
      if (childPositions.length > 0) {
        // Calculate average of all children positions
        const avgChild = new THREE.Vector3()
        childPositions.forEach(pos => avgChild.add(pos))
        avgChild.divideScalar(childPositions.length)
        
        averageChildPosition = [avgChild.x, avgChild.y, avgChild.z]
        
        console.log(`[placeBit] Joint ${jointId}:`, {
          jointPos: { x: jointPos.x, y: jointPos.y, z: jointPos.z },
          avgChildPos: averageChildPosition
        })
      }
    } else if (boneObj) {
      // No children - get world position from live object
      const jointPos = new THREE.Vector3()
      boneObj.updateMatrixWorld(true)
      boneObj.getWorldPosition(jointPos)
      jointWorldPosition = [jointPos.x, jointPos.y, jointPos.z]
    } else if (bone) {
      // Fallback to static skeleton data
      jointWorldPosition = [bone.position.x, bone.position.y, bone.position.z]
    }
    
    const mktCtx = state.pendingMarketplaceContext

    const newInstance: BitInstance = {
      id: uuidv4(),
      bitId,
      jointId,
      transform: {
        // Position as offset from bone (will be converted to world in TransformableBit)
        // For now, use [0,0,0] and store target in metadata
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1.0, 1.0, 1.0]
      },
      material: getBit(bitId)?.defaultMaterial ?? defaultChannels('default'),
      isDirty: true,
      // Store calculated data for TransformableBit to use after bit loads
      metadata: {
        jointWorldPosition: jointWorldPosition,
        averageChildPosition: averageChildPosition
      },
      // Attach marketplace trial context if present
      ...(mktCtx ? {
        marketplaceItemId: mktCtx.itemId,
        isPurchased: false,
        marketplaceTitle: mktCtx.title,
        marketplacePriceUsd: mktCtx.priceUsd,
        marketplacePreviewImage: mktCtx.previewImage,
      } : {})
    }
    
    const afterState = [...beforeState, newInstance]
    
    set((state) => ({
      placedBits: afterState,
      selectedBitId: null,  // Exit placement mode
      selectedInstanceId: newInstance.id,  // Select the newly placed bit
      selectedInstanceIds: new Set([newInstance.id]),
      hoveredJointId: null,
      isDirty: true,  // Mark as dirty
      pendingMarketplaceContext: null,  // Clear marketplace context after placement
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
    // Keep legacy action: apply a preset by ID using presetToChannels
    // Import lazily to avoid circular deps
    const { presetToChannels } = require('./materials') as typeof import('./materials')
    const channels: MaterialChannels = presetToChannels(materialId)
    const state = get()
    const beforeState = state.placedBits
    const afterState = beforeState.map(bit =>
      bit.id === instanceId
        ? { ...bit, material: channels }
        : bit
    )
    set((state) => ({
      placedBits: afterState,
      isDirty: true,
      history: recordAction(
        state.history,
        'updateMaterial',
        beforeState,
        afterState,
        `Applied preset "${materialId}"`
      )
    }))
  },

  updateBitMaterialChannels: (instanceId, channels) => {
    const state = get()
    const beforeState = state.placedBits
    const afterState = beforeState.map(bit =>
      bit.id === instanceId
        ? { ...bit, material: { ...bit.material, ...channels }, materialLoadedFromGlb: true }
        : bit
    )
    set((state) => ({
      placedBits: afterState,
      isDirty: true,
      history: recordAction(
        state.history,
        'updateMaterial',
        beforeState,
        afterState,
        'Updated material channels'
      )
    }))
  },

  setBitMaterialFromGlb: (instanceId, channels) => {
    set((state) => ({
      placedBits: state.placedBits.map(bit =>
        bit.id === instanceId
          ? { ...bit, material: channels, materialLoadedFromGlb: true }
          : bit
      ),
    }))
  },

  saveCustomMaterial: (name, channels) => {
    const id = uuidv4()
    const saved: SavedMaterial = {
      id,
      name,
      channels,
      createdAt: new Date().toISOString(),
    }
    set(state => ({
      savedMaterials: [...state.savedMaterials, saved],
      isDirty: true,
    }))
    return id
  },

  deleteCustomMaterial: (id) => {
    set(state => ({
      savedMaterials: state.savedMaterials.filter(m => m.id !== id),
      isDirty: true,
    }))
  },

  applyCustomMaterial: (instanceId, savedId) => {
    const saved = get().savedMaterials.find(m => m.id === savedId)
    if (!saved) return
    const state = get()
    const beforeState = state.placedBits
    const afterState = beforeState.map(bit =>
      bit.id === instanceId
        ? { ...bit, material: { ...saved.channels } }
        : bit
    )
    set((state) => ({
      placedBits: afterState,
      isDirty: true,
      history: recordAction(
        state.history,
        'updateMaterial',
        beforeState,
        afterState,
        `Applied saved material "${saved.name}"`
      )
    }))
  },
  
  updateBitPosition: (instanceId, position) => {
    const state = get()
    const beforeState = state.placedBits
    const bit = beforeState.find(b => b.id === instanceId)
    
    console.log(`[avatarStore] updateBitPosition:`, {
      instanceId: instanceId.slice(0, 8),
      bitId: bit?.bitId,
      jointId: bit?.jointId,
      oldPosition: bit?.transform.position,
      newPosition: position,
      wasDirty: bit?.isDirty
    })
    
    const afterState = beforeState.map(bit =>
      bit.id === instanceId 
        ? { ...bit, transform: { ...bit.transform, position }, isDirty: false } // Clear isDirty - transforms are now in local space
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
        ? { ...bit, transform: { ...bit.transform, scale }, isDirty: false } // Clear isDirty - transforms are now in local space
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
        ? { ...bit, transform: { ...bit.transform, rotation }, isDirty: false } // Clear isDirty - transforms are now in local space
        : bit
    )
    
    set({
      placedBits: afterState,
      isDirty: true
    })
  },

  updateBitTransform: (instanceId, position, rotation, scale) => {
    const beforeState = get().placedBits
    const afterState = beforeState.map(bit =>
      bit.id === instanceId
        ? { ...bit, transform: { position, rotation, scale }, isDirty: false }
        : bit
    )
    set({ placedBits: afterState, isDirty: true })
  },

  changeBitJoint: (instanceId, newJointId) => {
    const state = get()
    const bit = state.placedBits.find(b => b.id === instanceId)
    if (!bit) return

    const beforeState = state.placedBits

    // Get Three.js bone objects for old and new joints
    const oldBoneObj = getBoneObject(bit.jointId)
    const newBoneObj = getBoneObject(newJointId)
    if (!oldBoneObj || !newBoneObj) {
      // Bone objects aren't in the scene yet (e.g. skeleton not loaded).
      // Fall back to a plain joint swap; the stored transform remains in the old
      // bone's local space, so world-space preservation is not guaranteed here.
      const afterState = beforeState.map(b =>
        b.id === instanceId ? { ...b, jointId: newJointId } : b
      )
      set({
        placedBits: afterState,
        isDirty: true,
        history: recordAction(state.history, 'changeJoint', beforeState, afterState, `Changed bit joint to "${newJointId}"`),
      })
      return
    }

    // Build the current local-space matrix from stored transform.
    // Euler order 'XYZ' matches the order used throughout TransformableBit.
    const [px, py, pz] = bit.transform.position
    const [rx, ry, rz] = bit.transform.rotation
    const [sx, sy, sz] = bit.transform.scale
    const localQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'))
    const localMatrix = new THREE.Matrix4().compose(
      new THREE.Vector3(px, py, pz),
      localQuat,
      new THREE.Vector3(sx, sy, sz)
    )

    // World matrix of the bit = oldBoneWorldMatrix × localMatrix.
    // updateWorldMatrix(true, false) walks ancestors before computing, so the
    // result is correct even if the skeleton's parents haven't been updated yet.
    oldBoneObj.updateWorldMatrix(true, false)
    const worldMatrix = new THREE.Matrix4().multiplyMatrices(oldBoneObj.matrixWorld, localMatrix)

    // New local matrix = newBoneWorldInverse × worldMatrix
    newBoneObj.updateWorldMatrix(true, false)
    const newBoneWorldInv = newBoneObj.matrixWorld.clone().invert()
    const newLocalMatrix = new THREE.Matrix4().multiplyMatrices(newBoneWorldInv, worldMatrix)

    // Decompose into position / rotation / scale
    const newPos = new THREE.Vector3()
    const newQuat = new THREE.Quaternion()
    const newScale = new THREE.Vector3()
    newLocalMatrix.decompose(newPos, newQuat, newScale)
    const newEuler = new THREE.Euler().setFromQuaternion(newQuat, 'XYZ')

    const afterState = beforeState.map(b =>
      b.id === instanceId
        ? {
            ...b,
            jointId: newJointId,
            transform: {
              position: [newPos.x, newPos.y, newPos.z] as [number, number, number],
              rotation: [newEuler.x, newEuler.y, newEuler.z] as [number, number, number],
              scale: [newScale.x, newScale.y, newScale.z] as [number, number, number],
            },
            isDirty: false, // do NOT trigger auto-placement — world position is already correct
          }
        : b
    )
    set({
      placedBits: afterState,
      isDirty: true,
      history: recordAction(state.history, 'changeJoint', beforeState, afterState, `Changed bit joint to "${newJointId}"`),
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
    set({ selectedInstanceId: instanceId, selectedInstanceIds: new Set(instanceId ? [instanceId] : []), selectedBitId: null })
  },
  
  setHoveredJoint: (jointId) => {
    set({ hoveredJointId: jointId })
  },
  
  setTransformMode: (mode) => {
    set({ transformMode: mode })
  },
  
  // Outliner Actions
  setOutlinerViewMode: (mode) => {
    set({ outlinerViewMode: mode })
  },
  
  toggleObjectVisibility: (objectId) => {
    set((state) => {
      const newHidden = new Set(state.hiddenObjects)
      if (newHidden.has(objectId)) {
        newHidden.delete(objectId)
      } else {
        newHidden.add(objectId)
      }
      return { hiddenObjects: newHidden }
    })
  },
  
  toggleObjectLock: (objectId) => {
    set((state) => {
      const newLocked = new Set(state.lockedObjects)
      if (newLocked.has(objectId)) {
        newLocked.delete(objectId)
      } else {
        newLocked.add(objectId)
      }
      return { lockedObjects: newLocked }
    })
  },
  
  setSelectedObject: (objectId, objectType) => {
    const newInstanceId = objectType === 'bit' ? objectId : null
    set({ 
      selectedObjectId: objectId,
      selectedObjectType: objectType,
      // Sync with selectedInstanceId for bits
      selectedInstanceId: newInstanceId,
      selectedInstanceIds: new Set(newInstanceId ? [newInstanceId] : []),
    })
  },
  
  isObjectHidden: (objectId) => {
    return get().hiddenObjects.has(objectId)
  },
  
  isObjectLocked: (objectId) => {
    return get().lockedObjects.has(objectId)
  },
  
  // Panel Collapse Actions
  toggleLeftPanel: () => {
    set((state) => ({ leftPanelCollapsed: !state.leftPanelCollapsed }))
  },
  
  toggleRightOutliner: () => {
    set((state) => ({ rightOutlinerCollapsed: !state.rightOutlinerCollapsed }))
  },
  
  toggleRightProperties: () => {
    set((state) => ({ rightPropertiesCollapsed: !state.rightPropertiesCollapsed }))
  },
  
  toggleBottomPanel: () => {
    set((state) => ({ bottomPanelCollapsed: !state.bottomPanelCollapsed }))
  },
  
  setRightPanelSplitRatio: (ratio: number) => {
    // Clamp between 0.2 and 0.8 to prevent panels from becoming too small
    const clampedRatio = Math.max(0.2, Math.min(0.8, ratio))
    set({ rightPanelSplitRatio: clampedRatio })
  },
  
  // Viewport Settings Actions
  toggleSkeletonHelpers: () => {
    set((state) => ({ showSkeletonHelpers: !state.showSkeletonHelpers }))
  },
  
  toggleEnvironment: () => {
    set((state) => {
      const newValue = !state.showEnvironment
      if (typeof window !== 'undefined') {
        localStorage.setItem('showEnvironment', newValue.toString())
      }
      return { showEnvironment: newValue }
    })
  },

  setStudioBaseColor: (color: string) => {
    if (typeof window !== 'undefined') localStorage.setItem('studioBaseColor', color)
    set({ studioBaseColor: color })
  },

  toggleJointHandles: () => {
    set((state) => ({ showJointHandles: !state.showJointHandles }))
  },

  toggleGrid: () => {
    set((state) => ({ showGrid: !state.showGrid }))
  },

  setBackgroundColor: (color) => {
    if (typeof window !== 'undefined') localStorage.setItem('backgroundColor', color)
    set({ backgroundColor: color })
  },

  // Splat Transform Actions
  setSplatPosition: (pos) => {
    if (typeof window !== 'undefined') localStorage.setItem('splatPosition', JSON.stringify(pos))
    set({ splatPosition: pos })
  },
  setSplatRotation: (rot) => {
    if (typeof window !== 'undefined') localStorage.setItem('splatRotation', JSON.stringify(rot))
    set({ splatRotation: rot })
  },
  setSplatScale: (scale) => {
    if (typeof window !== 'undefined') localStorage.setItem('splatScale', scale.toString())
    set({ splatScale: scale })
  },
  setSplatVisible: (visible) => {
    if (typeof window !== 'undefined') localStorage.setItem('splatVisible', visible.toString())
    set({ splatVisible: visible })
  },
  resetSplat: () => {
    const pos: [number, number, number] = [0, 0, 0]
    const rot: [number, number, number] = [0, 0, 0]
    const scale = 1
    const visible = true
    if (typeof window !== 'undefined') {
      localStorage.setItem('splatPosition', JSON.stringify(pos))
      localStorage.setItem('splatRotation', JSON.stringify(rot))
      localStorage.setItem('splatScale', scale.toString())
      localStorage.setItem('splatVisible', visible.toString())
    }
    set({ splatPosition: pos, splatRotation: rot, splatScale: scale, splatVisible: visible })
  },

  // Drag-and-drop actions
  startDraggingBit: (bitId) => {
    set({ isDraggingBit: true, draggingBitId: bitId, dragHoveredBone: null })
  },
  stopDraggingBit: () => {
    set({ isDraggingBit: false, draggingBitId: null, dragHoveredBone: null })
  },
  setDragHoveredBone: (boneName) => {
    set({ dragHoveredBone: boneName })
  },  
  // History Actions
  undo: () => {
    const state = get()
    const { history: newHistory, stateToRestore } = undo(state.history)

    if (stateToRestore !== null) {
      // Prune appliedCollections refs whose bits were removed by the undo
      const activeIds = new Set(stateToRestore.map(b => b.sourceCollectionId).filter(Boolean) as string[])
      const prunedRefs = (state.appliedCollections ?? []).filter(r => activeIds.has(r.collectionId))

      set({
        placedBits: stateToRestore,
        appliedCollections: prunedRefs,
        history: newHistory,
        isDirty: true
      })
      // Notify all TransformableBit components to update their THREE.js objects
      // Use queueMicrotask to let React re-render first with new state
      queueMicrotask(() => {
        window.dispatchEvent(new CustomEvent('avatarTransformsUpdated'))
      })
    }
  },

  redo: () => {
    const state = get()
    const { history: newHistory, stateToRestore } = redo(state.history)

    if (stateToRestore !== null) {
      // Prune appliedCollections refs whose bits are not present in the restored state
      const activeIds = new Set(stateToRestore.map(b => b.sourceCollectionId).filter(Boolean) as string[])
      const prunedRefs = (state.appliedCollections ?? []).filter(r => activeIds.has(r.collectionId))

      set({
        placedBits: stateToRestore,
        appliedCollections: prunedRefs,
        history: newHistory,
        isDirty: true
      })
      // Notify all TransformableBit components to update their THREE.js objects
      // Use queueMicrotask to let React re-render first with new state
      queueMicrotask(() => {
        window.dispatchEvent(new CustomEvent('avatarTransformsUpdated'))
      })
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
  },
  
  // Mirror Actions
  mirrorBit: (bitId: string, direction: 'leftToRight' | 'rightToLeft', duplicate: boolean = false) => {
    const state = get()
    const beforeState = state.placedBits
    
    const bit = beforeState.find(b => b.id === bitId)
    if (!bit) return
    
    const mirroredBit = mirrorBitInstance(bit, direction)
    
    let afterState: BitInstance[]
    if (duplicate) {
      // Check if a bit with the same bitId already exists on the target bone
      const existingBitOnTargetBone = beforeState.find(
        b => b.bitId === bit.bitId && b.jointId === mirroredBit.jointId
      )
      
      if (existingBitOnTargetBone) {
        // Update existing bit's transform
        afterState = beforeState.map(b => 
          b.id === existingBitOnTargetBone.id 
            ? { ...b, transform: mirroredBit.transform }
            : b
        )
      } else {
        // Add new mirrored bit
        afterState = [...beforeState, { ...mirroredBit, id: uuidv4() }]
      }
    } else {
      // Replace original with mirrored version
      afterState = beforeState.map(b => b.id === bitId ? mirroredBit : b)
    }
    
    set((state) => ({
      placedBits: afterState,
      isDirty: true,
      history: recordAction(
        state.history,
        'updatePosition',
        beforeState,
        afterState,
        `${duplicate ? 'Duplicate & mirror' : 'Mirror'} bit ${direction === 'leftToRight' ? 'L→R' : 'R→L'}`
      )
    }))
  },
  
  mirrorAllBits: (direction: 'leftToRight' | 'rightToLeft', duplicate: boolean = false, onlyExisting: boolean = false) => {
    const state = get()
    const beforeState = state.placedBits
    
    let afterState: BitInstance[]
    if (duplicate) {
      // Create a map of target bone -> existing bits
      const targetBoneMap = new Map<string, BitInstance[]>()
      beforeState.forEach(bit => {
        if (!targetBoneMap.has(bit.jointId)) {
          targetBoneMap.set(bit.jointId, [])
        }
        targetBoneMap.get(bit.jointId)!.push(bit)
      })
      
      // Process bits to mirror (only those that have valid opposite bones)
      const bitsToProcess = beforeState.filter(bit => {
        const oppositeBone = swapBoneName(bit.jointId, direction)
        // Only process if bone actually changes (has a valid opposite)
        if (oppositeBone === bit.jointId) return false
        // If onlyExisting is true, already filtered above
        return true
      })
      
      const updates: BitInstance[] = []
      const newBits: BitInstance[] = []
      
      bitsToProcess.forEach(bit => {
        const mirroredBit = mirrorBitInstance(bit, direction)
        
        // Check if a bit with the same bitId already exists on target bone
        const existingBitsOnTarget = targetBoneMap.get(mirroredBit.jointId) || []
        const existingMatch = existingBitsOnTarget.find(b => b.bitId === bit.bitId)
        
        if (existingMatch) {
          // Update existing bit
          updates.push({ ...existingMatch, transform: mirroredBit.transform })
        } else {
          // Create new bit
          newBits.push({ ...mirroredBit, id: uuidv4() })
        }
      })
      
      // Apply updates and add new bits
      afterState = beforeState.map(bit => {
        const update = updates.find(u => u.id === bit.id)
        return update || bit
      })
      afterState = [...afterState, ...newBits]
    } else {
      // Move bits to opposite side (only those with valid opposite bones)
      const bitsToMirror = beforeState.filter(bit => {
        const oppositeBone = swapBoneName(bit.jointId, direction)
        // Only mirror if bone actually changes
        return oppositeBone !== bit.jointId
      })
      
      const bitsToKeep = beforeState.filter(bit => {
        const oppositeBone = swapBoneName(bit.jointId, direction)
        // Keep if bone doesn't change (center bones or wrong direction)
        return oppositeBone === bit.jointId
      })
      
      const mirroredBits = bitsToMirror.map(bit => mirrorBitInstance(bit, direction))
      afterState = [...mirroredBits, ...bitsToKeep]
    }
    
    set((state) => ({
      placedBits: afterState,
      isDirty: true,
      history: recordAction(
        state.history,
        'updatePosition',
        beforeState,
        afterState,
        `${duplicate ? 'Duplicate & mirror' : 'Mirror'} all bits ${direction === 'leftToRight' ? 'L→R' : 'R→L'}`
      )
    }))
  },
  
  // Duplicate Action
  duplicateBit: (bitId: string) => {
    const state = get()
    const beforeState = state.placedBits
    
    const bit = beforeState.find(b => b.id === bitId)
    if (!bit) return
    
    // Create a new bit with a new ID but same properties
    // Keep isDirty: false to preserve the exact local transforms
    const duplicatedBit: BitInstance = {
      ...bit,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
      isDirty: false // Keep clean to preserve exact transform
    }
    
    const afterState = [...beforeState, duplicatedBit]
    
    set((state) => ({
      placedBits: afterState,
      isDirty: true,
      selectedInstanceId: duplicatedBit.id, // Select the new duplicate
      selectedInstanceIds: new Set([duplicatedBit.id]),
      history: recordAction(
        state.history,
        'placeBit',
        beforeState,
        afterState,
        'Duplicate bit'
      )
    }))
  },
  
  // Bit Collection Actions
  
  /**
   * Apply a bit collection to the current avatar as a single batch operation.
   * Records one undo entry for the entire collection.
   * Returns array of new instance IDs.
   */
  applyBitCollection: (bits: import('./avatarSchema').BitInstanceSchema[], conflictMode: 'add' | 'replace', sourceCollectionId?: string, collectionRef?: AppliedCollectionRef): string[] => {
    const state = get()
    const beforeState = state.placedBits

    // Determine which joints the collection targets
    const targetJoints = new Set(bits.map(b => b.jointId))

    let baseState: BitInstance[]
    if (conflictMode === 'replace') {
      // Remove existing bits on target joints
      baseState = beforeState.filter(b => !targetJoints.has(b.jointId))
    } else {
      // Keep all existing bits
      baseState = [...beforeState]
    }

    // Create new BitInstance objects for each collection bit
    const newInstanceIds: string[] = []
    const newBits: BitInstance[] = bits.map(bit => {
      const newId = uuidv4()
      newInstanceIds.push(newId)
      return {
        id: newId,
        bitId: bit.bitId,
        jointId: bit.jointId,
        transform: {
          position: [...bit.transform.position] as [number, number, number],
          rotation: [...bit.transform.rotation] as [number, number, number],
          scale: [...bit.transform.scale] as [number, number, number]
        },
        material: { ...bit.material },
        sourceCollectionId: sourceCollectionId || undefined,
        isDirty: false  // Transforms are pre-calculated from the collection
      }
    })

    const afterState = [...baseState, ...newBits]

    set((state) => ({
      placedBits: afterState,
      appliedCollections: collectionRef
        ? [
            ...(state.appliedCollections ?? []).filter(r => r.collectionId !== collectionRef.collectionId),
            collectionRef,
          ]
        : state.appliedCollections,
      isDirty: true,
      history: recordAction(
        state.history,
        'placeBit',
        beforeState,
        afterState,
        `Apply collection (${bits.length} bits)`
      )
    }))

    return newInstanceIds
  },

  acceptCollectionUpdate: (collectionId: string, newBits: import('./avatarSchema').BitInstanceSchema[], newRef: AppliedCollectionRef): string[] => {
    const state = get()
    const beforeState = state.placedBits

    // Remove all bits that came from this collection
    const withoutOld = beforeState.filter(b => b.sourceCollectionId !== collectionId)

    // Determine target joints from new bits
    const targetJoints = new Set(newBits.map(b => b.jointId))
    // Also remove any bits on the same joints (conflict replace)
    const baseState = withoutOld.filter(b => !targetJoints.has(b.jointId))

    const newInstanceIds: string[] = []
    const replacementBits: BitInstance[] = newBits.map(bit => {
      const newId = uuidv4()
      newInstanceIds.push(newId)
      return {
        id: newId,
        bitId: bit.bitId,
        jointId: bit.jointId,
        transform: {
          position: [...bit.transform.position] as [number, number, number],
          rotation: [...bit.transform.rotation] as [number, number, number],
          scale: [...bit.transform.scale] as [number, number, number]
        },
        material: { ...bit.material },
        sourceCollectionId: collectionId,
        isDirty: false
      }
    })

    const afterState = [...baseState, ...replacementBits]

    set((state) => ({
      placedBits: afterState,
      appliedCollections: [
        ...(state.appliedCollections ?? []).filter(r => r.collectionId !== collectionId),
        newRef,
      ],
      isDirty: true,
      history: recordAction(
        state.history,
        'placeBit',
        beforeState,
        afterState,
        `Update collection "${newRef.name}" (${newBits.length} bits)`
      )
    }))

    return newInstanceIds
  },

  setAppliedCollections: (refs: AppliedCollectionRef[]) => {
    set({ appliedCollections: refs })
  },
  
  setSelectedInstanceIds: (ids: Set<string>) => {
    set({ selectedInstanceIds: ids })
  },
  
  toggleInstanceSelection: (instanceId: string) => {
    const state = get()
    const newSet = new Set(state.selectedInstanceIds)
    const currentPrimary = state.selectedInstanceId

    if (newSet.has(instanceId)) {
      // Deselecting an item from the multi-select set
      newSet.delete(instanceId)
      
      if (instanceId === currentPrimary) {
        // Removed item was the primary — promote another from set, or clear
        const remaining = Array.from(newSet)
        if (remaining.length > 0) {
          // Promote the most recently added (last in set) to primary
          set({ selectedInstanceId: remaining[remaining.length - 1], selectedInstanceIds: newSet })
        } else {
          // Nothing left selected
          set({ selectedInstanceId: null, selectedInstanceIds: newSet })
        }
      } else {
        set({ selectedInstanceIds: newSet })
      }
    } else {
      // Adding a new item — make it primary, ensure old primary is in the set
      if (currentPrimary && !newSet.has(currentPrimary)) {
        newSet.add(currentPrimary)
      }
      newSet.add(instanceId)
      set({ selectedInstanceId: instanceId, selectedInstanceIds: newSet, selectedBitId: null })
    }
  },
  
  selectBitsByBoneSubtree: (rootBone: string) => {
    const state = get()
    const subtreeBones = new Set(getBoneSubtree(rootBone))
    const matchingIds = new Set(
      state.placedBits
        .filter(bit => subtreeBones.has(bit.jointId))
        .map(bit => bit.id)
    )
    set({ selectedInstanceIds: matchingIds })
  },
  
  setCollectionConflictPreference: (pref: 'add' | 'replace' | null) => {
    set({ collectionConflictPreference: pref })
  }
}))

/**
 * Helper function to mirror a bit instance
 * Uses shared mirror utilities from mirrorUtils.ts
 */
function mirrorBitInstance(bit: BitInstance, direction: 'leftToRight' | 'rightToLeft'): BitInstance {
  const mirrored = mirrorBitData(bit, direction)
  return {
    ...mirrored,
    isDirty: false  // Keep clean since we've done proper transform calculation
  }
}
