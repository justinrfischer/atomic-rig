/**
 * AI Critique Provider
 *
 * Calls Claude Sonnet 4.6 with vision to evaluate a viewport screenshot
 * against the user's original prompt. Returns quality scores and fix actions.
 *
 * Cache hit verification: check usage.cache_read_input_tokens > 0.
 */

import Anthropic from '@anthropic-ai/sdk'
import { CRITIQUE_SYSTEM_PROMPT } from './critiquePrompt'
import type { CritiqueResult } from './critiqueTypes'
import type { PlacedBitContext } from './types'

function sanitize(s: string, maxLen = 64): string {
  return s.replace(/[\r\n\t]/g, ' ').slice(0, maxLen)
}

function getClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY is not set')
  }
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
}

export function parseCritiqueResponse(text: string): CritiqueResult {
  const cleaned = text
    .replace(/^```(?:json)?\n?/, '')
    .replace(/\n```[\s\S]*$/, '')
    .trim()
  const parsed = JSON.parse(cleaned)
  const scores = parsed.scores
  if (
    typeof parsed.quality_score !== 'number' ||
    !['material', 'structural', 'both', 'done'].includes(parsed.issue_type) ||
    typeof parsed.critique_text !== 'string' ||
    typeof scores?.coverage !== 'number' ||
    typeof scores?.style_match !== 'number' ||
    typeof scores?.color_coherence !== 'number' ||
    typeof scores?.completeness !== 'number'
  ) {
    throw new Error('Invalid critique response shape')
  }
  return parsed as CritiqueResult
}

export function computeMadeProgress(
  qualityScore: number,
  previousScore: number | undefined,
): boolean {
  if (previousScore === undefined) return true
  return Math.round((qualityScore - previousScore) * 1000) / 1000 >= 0.1
}

export interface CallCritiqueOptions {
  prompt: string
  imageBase64: string
  currentAvatar: PlacedBitContext[]
}

export async function callCritique(options: CallCritiqueOptions): Promise<CritiqueResult> {
  const { prompt, imageBase64, currentAvatar } = options
  const client = getClient()

  const avatarList =
    currentAvatar.length > 0
      ? currentAvatar
          .map(
            (b) =>
              `- instanceId: ${sanitize(b.instanceId, 128)} | name: ${sanitize(b.bitName)} | bone: ${sanitize(b.boneName)}${b.material ? ` | material: ${sanitize(b.material)}` : ''}`,
          )
          .join('\n')
      : '(no bits placed)'

  const userText = `USER PROMPT: ${prompt}\n\nCURRENT AVATAR:\n${avatarList}`

  // Strip data URL prefix to get raw base64
  const base64Data = imageBase64.replace(/^data:image\/jpeg;base64,/, '')

  const response = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 2048,
    system: [
      {
        type: 'text',
        text: CRITIQUE_SYSTEM_PROMPT,
        cache_control: { type: 'ephemeral' },
      },
    ],
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: userText },
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/jpeg', data: base64Data },
          },
        ],
      },
    ],
  })

  const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === 'text')
  if (!textBlock) {
    throw new Error('No text block in critique response')
  }

  if (process.env.NODE_ENV === 'development') {
    const usage = response.usage as unknown as Record<string, number>
    console.log('[critique] tokens:', {
      input: usage.input_tokens,
      cacheWrite: usage.cache_creation_input_tokens ?? 0,
      cacheRead: usage.cache_read_input_tokens ?? 0,
      output: usage.output_tokens,
    })
  }

  return parseCritiqueResponse(textBlock.text)
}
