import type { AssistantAction, PlacedBitContext } from './types'

export interface CritiqueScores {
  coverage: number
  style_match: number
  color_coherence: number
  completeness: number
}

export interface CritiqueResult {
  quality_score: number
  issue_type: 'material' | 'structural' | 'both' | 'done'
  actions?: AssistantAction[]
  critique_text: string
  scores: CritiqueScores
}

export interface CritiqueRequest {
  prompt: string
  imageBase64: string
  currentAvatar: PlacedBitContext[]
  previousScore?: number
}

export interface CritiqueApiSuccessResponse {
  success: true
  result: CritiqueResult & { made_progress: boolean }
}

export interface CritiqueApiErrorResponse {
  success: false
  error: string
}

export type CritiqueApiResponse = CritiqueApiSuccessResponse | CritiqueApiErrorResponse

export interface IterationStatus {
  pass: number
  maxPasses: number
  phase: 'building' | 'capturing' | 'critiquing' | 'refining'
}

export interface LastCritique {
  text: string
  scores: CritiqueScores
}
