/**
 * History Manager - Undo/Redo System for Avatar Store
 * 
 * Manages history stack for undoable actions:
 * - placeBit
 * - removeBit
 * - updateBitPosition
 * - updateBitRotation
 * - updateBitScale
 * - updateBitMaterial
 */

import { BitInstance } from './avatarStore'

/**
 * Action types that can be undone/redone
 */
export type HistoryActionType =
  | 'placeBit'
  | 'removeBit'
  | 'updatePosition'
  | 'updateRotation'
  | 'updateScale'
  | 'updateMaterial'
  | 'changeJoint'

/**
 * History entry - stores state snapshot before an action
 */
export interface HistoryEntry {
  type: HistoryActionType
  timestamp: number
  beforeState: BitInstance[]  // Full state snapshot before action
  afterState: BitInstance[]   // Full state snapshot after action
  description: string         // Human-readable description for debugging
}

/**
 * History Manager Configuration
 */
export interface HistoryConfig {
  maxHistorySize: number  // Maximum number of history entries (default: 50)
}

/**
 * History Manager State
 */
export interface HistoryState {
  undoStack: HistoryEntry[]
  redoStack: HistoryEntry[]
  config: HistoryConfig
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: HistoryConfig = {
  maxHistorySize: 50
}

/**
 * Create a new history manager
 */
export function createHistoryManager(config: Partial<HistoryConfig> = {}): HistoryState {
  return {
    undoStack: [],
    redoStack: [],
    config: { ...DEFAULT_CONFIG, ...config }
  }
}

/**
 * Record an action in history
 * 
 * @param history - Current history state
 * @param type - Type of action
 * @param beforeState - State before action
 * @param afterState - State after action
 * @param description - Human-readable description
 * @returns Updated history state
 */
export function recordAction(
  history: HistoryState,
  type: HistoryActionType,
  beforeState: BitInstance[],
  afterState: BitInstance[],
  description: string
): HistoryState {
  const entry: HistoryEntry = {
    type,
    timestamp: Date.now(),
    beforeState: deepClone(beforeState),
    afterState: deepClone(afterState),
    description
  }
  
  // Add to undo stack
  let newUndoStack = [...history.undoStack, entry]
  
  // Trim stack if exceeds max size
  if (newUndoStack.length > history.config.maxHistorySize) {
    newUndoStack = newUndoStack.slice(1)
  }
  
  return {
    ...history,
    undoStack: newUndoStack,
    redoStack: [] // Clear redo stack on new action
  }
}

/**
 * Undo the last action
 * 
 * @param history - Current history state
 * @returns Updated history state and the state to restore, or null if nothing to undo
 */
export function undo(history: HistoryState): { 
  history: HistoryState
  stateToRestore: BitInstance[] | null
} {
  if (history.undoStack.length === 0) {
    return { history, stateToRestore: null }
  }
  
  const lastEntry = history.undoStack[history.undoStack.length - 1]
  const newUndoStack = history.undoStack.slice(0, -1)
  const newRedoStack = [...history.redoStack, lastEntry]
  
  return {
    history: {
      ...history,
      undoStack: newUndoStack,
      redoStack: newRedoStack
    },
    stateToRestore: deepClone(lastEntry.beforeState)
  }
}

/**
 * Redo the last undone action
 * 
 * @param history - Current history state
 * @returns Updated history state and the state to restore, or null if nothing to redo
 */
export function redo(history: HistoryState): {
  history: HistoryState
  stateToRestore: BitInstance[] | null
} {
  if (history.redoStack.length === 0) {
    return { history, stateToRestore: null }
  }
  
  const lastEntry = history.redoStack[history.redoStack.length - 1]
  const newRedoStack = history.redoStack.slice(0, -1)
  const newUndoStack = [...history.undoStack, lastEntry]
  
  return {
    history: {
      ...history,
      undoStack: newUndoStack,
      redoStack: newRedoStack
    },
    stateToRestore: deepClone(lastEntry.afterState)
  }
}

/**
 * Check if undo is available
 */
export function canUndo(history: HistoryState): boolean {
  return history.undoStack.length > 0
}

/**
 * Check if redo is available
 */
export function canRedo(history: HistoryState): boolean {
  return history.redoStack.length > 0
}

/**
 * Clear all history
 */
export function clearHistory(history: HistoryState): HistoryState {
  return {
    ...history,
    undoStack: [],
    redoStack: []
  }
}

/**
 * Deep clone an object (for state snapshots)
 */
function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj))
}

/**
 * Get history statistics (for debugging/UI)
 */
export function getHistoryStats(history: HistoryState): {
  undoCount: number
  redoCount: number
  totalActions: number
  oldestAction: string | null
  newestAction: string | null
} {
  const undoCount = history.undoStack.length
  const redoCount = history.redoStack.length
  
  return {
    undoCount,
    redoCount,
    totalActions: undoCount + redoCount,
    oldestAction: history.undoStack[0]?.description || null,
    newestAction: history.undoStack[undoCount - 1]?.description || null
  }
}
