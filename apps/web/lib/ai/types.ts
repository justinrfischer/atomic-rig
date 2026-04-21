/**
 * Shared types for the AI avatar assistant.
 * These define the structured output Claude returns and the actions
 * the editor applies to the avatar store.
 */

export type AssistantActionType = 'add_bit' | 'change_material' | 'remove_bit' | 'clear_avatar'

export interface AddBitAction {
  action: 'add_bit'
  bitId: string
  boneName: string
  /** Optional material preset name, e.g. "brushed_steel_01" */
  material?: string
}

export interface ChangeMaterialAction {
  action: 'change_material'
  /** Instance ID of the placed bit to update */
  instanceId: string
  material: string
}

export interface RemoveBitAction {
  action: 'remove_bit'
  instanceId: string
}

export interface ClearAvatarAction {
  action: 'clear_avatar'
}

export type AssistantAction =
  | AddBitAction
  | ChangeMaterialAction
  | RemoveBitAction
  | ClearAvatarAction

export interface AssistantResult {
  actions: AssistantAction[]
  explanation: string
}

/** Minimal bit description passed to Claude in the user turn */
export interface BitContext {
  id: string
  name: string
  category: string
  description: string
  tags: string[]
  preferredBones?: string[]
}

/** Current avatar state passed for bulk-change requests */
export interface PlacedBitContext {
  instanceId: string
  bitId: string
  bitName: string
  boneName: string
  material?: string
}

export interface AssistantRequest {
  mode: 'build' | 'bulk_change'
  prompt: string
  /** Populated for bulk_change mode */
  currentAvatar?: PlacedBitContext[]
}

export interface AssistantErrorResponse {
  success: false
  error: string
}

export interface AssistantSuccessResponse {
  success: true
  result: AssistantResult
}

export type AssistantApiResponse = AssistantSuccessResponse | AssistantErrorResponse
