/**
 * AI Assistant Action Validator
 *
 * Claude occasionally emits bitIds that aren't in the provided catalog, or
 * material preset names that don't exist in lib/materials.ts. Before handing
 * actions to the client, we filter out invalid ones and track what got
 * dropped so we can surface it (and so silent failures like a gray avatar
 * can't happen again).
 *
 * Rules:
 *   add_bit                   bitId must be in the allowed set (bits from RAG
 *                             or currently-placed avatar)
 *                             material (if set) must be a real preset ID
 *                             boneName must be in MIXAMO_BONES
 *   change_material           material must be a real preset ID
 *                             instanceId must exist on the current avatar
 *   update_material_channels  instanceId must exist; channel fields clamped
 *                             to valid ranges
 *   remove_bit                instanceId must exist
 *   duplicate_bit             instanceId must exist
 *   mirror                    direction must be one of the two valid values
 *   clear_avatar              always valid
 */

import { MaterialPresets } from '@/lib/materials'
import { MIXAMO_BONES } from '@/lib/mixamoBones'
import type {
  AssistantAction,
  AssistantResult,
  BitContext,
  PlacedBitContext,
} from './types'

const VALID_BONE_SET: ReadonlySet<string> = new Set(MIXAMO_BONES)

export interface ValidationReport {
  actions: AssistantAction[]
  dropped: Array<{ action: AssistantAction; reason: string }>
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min
  return Math.max(min, Math.min(max, value))
}

function clampColor(
  color: [number, number, number] | undefined,
): [number, number, number] | undefined {
  if (!Array.isArray(color) || color.length !== 3) return undefined
  return [clamp(color[0], 0, 1), clamp(color[1], 0, 1), clamp(color[2], 0, 1)]
}

export function validateAssistantResult(
  result: AssistantResult,
  ctx: { relevantBits: BitContext[]; currentAvatar: PlacedBitContext[] },
): ValidationReport {
  const allowedBitIds = new Set<string>([
    ...ctx.relevantBits.map((b) => b.id),
    ...ctx.currentAvatar.map((b) => b.bitId),
  ])
  const allowedInstanceIds = new Set<string>(ctx.currentAvatar.map((b) => b.instanceId))

  const kept: AssistantAction[] = []
  const dropped: ValidationReport['dropped'] = []

  // Instance IDs created by earlier add_bit / duplicate_bit actions in this
  // same response can't be validated — we don't know them yet (client
  // generates UUIDs on placement). Track them by index so later actions
  // referencing them via instanceId are allowed.
  //
  // Note: in practice Claude doesn't emit follow-up actions against bits it
  // just placed in the same turn. If this changes we need a client-side
  // resolver. For now, unknown instanceIds are dropped.

  for (const action of result.actions) {
    switch (action.action) {
      case 'add_bit': {
        if (!allowedBitIds.has(action.bitId)) {
          dropped.push({ action, reason: `unknown bitId "${action.bitId}"` })
          break
        }
        if (!VALID_BONE_SET.has(action.boneName)) {
          dropped.push({ action, reason: `unknown boneName "${action.boneName}"` })
          break
        }
        if (action.material && !MaterialPresets[action.material]) {
          // Don't drop the whole action — just strip the bad material so the
          // bit still gets placed with its default material.
          const { material, ...rest } = action
          kept.push({ ...rest, action: 'add_bit' })
          dropped.push({
            action: { ...action },
            reason: `unknown material preset "${material}" (bit still placed with default)`,
          })
          break
        }
        kept.push(action)
        break
      }

      case 'change_material': {
        if (!allowedInstanceIds.has(action.instanceId)) {
          dropped.push({ action, reason: `unknown instanceId "${action.instanceId}"` })
          break
        }
        if (!MaterialPresets[action.material]) {
          dropped.push({ action, reason: `unknown material preset "${action.material}"` })
          break
        }
        kept.push(action)
        break
      }

      case 'update_material_channels': {
        if (!allowedInstanceIds.has(action.instanceId)) {
          dropped.push({ action, reason: `unknown instanceId "${action.instanceId}"` })
          break
        }
        // Clamp channel values to valid ranges instead of dropping
        const c = action.channels ?? {}
        const cleanedChannels: typeof action.channels = {}
        if (c.albedo && Array.isArray(c.albedo.color)) {
          const col = clampColor(c.albedo.color)
          if (col) cleanedChannels.albedo = { color: col }
        }
        if (c.roughness && typeof c.roughness.value === 'number') {
          cleanedChannels.roughness = { value: clamp(c.roughness.value, 0, 1) }
        }
        if (c.metalness && typeof c.metalness.value === 'number') {
          cleanedChannels.metalness = { value: clamp(c.metalness.value, 0, 1) }
        }
        if (c.emission) {
          const col = clampColor(c.emission.color)
          const intensity =
            typeof c.emission.intensity === 'number' ? clamp(c.emission.intensity, 0, 5) : 0
          if (col) cleanedChannels.emission = { color: col, intensity }
        }
        if (c.ao && typeof c.ao.intensity === 'number') {
          cleanedChannels.ao = { intensity: clamp(c.ao.intensity, 0, 1) }
        }
        if (Object.keys(cleanedChannels).length === 0) {
          dropped.push({ action, reason: 'no valid channel fields' })
          break
        }
        kept.push({ ...action, channels: cleanedChannels })
        break
      }

      case 'remove_bit':
      case 'duplicate_bit': {
        if (!allowedInstanceIds.has(action.instanceId)) {
          dropped.push({ action, reason: `unknown instanceId "${action.instanceId}"` })
          break
        }
        kept.push(action)
        break
      }

      case 'mirror': {
        if (action.direction !== 'leftToRight' && action.direction !== 'rightToLeft') {
          dropped.push({ action, reason: `invalid direction "${action.direction}"` })
          break
        }
        kept.push(action)
        break
      }

      case 'clear_avatar': {
        kept.push(action)
        break
      }

      default: {
        dropped.push({ action, reason: `unknown action type` })
      }
    }
  }

  return { actions: kept, dropped }
}
