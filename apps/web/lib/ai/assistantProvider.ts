/**
 * AI Assistant Provider
 *
 * Abstracts the LLM backend so it can be swapped (Haiku → Gemma) without
 * changing assistant logic. Current implementation: Claude Haiku 4.5
 * with prompt caching on the static system prompt.
 *
 * Cost: ~$0.005/interaction at RAG scale (see monetization spec).
 * Cache hit verification: check usage.cache_read_input_tokens > 0.
 */

import Anthropic from '@anthropic-ai/sdk'
import { AVATAR_ASSISTANT_SYSTEM_PROMPT } from './assistantPrompt'
import type { AssistantRequest, AssistantResult, BitContext, PlacedBitContext } from './types'

function getClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY is not set')
  }
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
}

/**
 * Build the user-turn message for BUILD mode.
 * This content is volatile (per-request) and is NOT cached.
 */
function buildUserMessage(prompt: string, bits: BitContext[]): string {
  const bitList = bits
    .map(
      (b) =>
        `- ID: ${b.id} | Name: ${b.name} | Category: ${b.category} | Tags: ${b.tags.join(', ')}${b.description ? ` | ${b.description}` : ''}`
    )
    .join('\n')

  return `MODE: BUILD
AVAILABLE BITS (select from these only):
${bitList}

USER REQUEST: ${prompt}`
}

/**
 * Build the user-turn message for BULK_CHANGE mode.
 */
function buildBulkChangeMessage(prompt: string, avatar: PlacedBitContext[]): string {
  const avatarState = avatar
    .map(
      (b) =>
        `- instanceId: ${b.instanceId} | bitId: ${b.bitId} | name: ${b.bitName} | bone: ${b.boneName}${b.material ? ` | material: ${b.material}` : ''}`
    )
    .join('\n')

  return `MODE: BULK_CHANGE
CURRENT AVATAR STATE:
${avatarState}

USER REQUEST: ${prompt}`
}

function parseAssistantResponse(text: string): AssistantResult {
  // Strip markdown code fences if Claude wraps the JSON
  const cleaned = text
    .replace(/^```(?:json)?\n?/, '')
    .replace(/\n?```$/, '')
    .trim()
  const parsed = JSON.parse(cleaned)
  if (!Array.isArray(parsed.actions) || typeof parsed.explanation !== 'string') {
    throw new Error('Invalid assistant response shape')
  }
  return parsed as AssistantResult
}

export interface AssistantProviderCallOptions {
  request: AssistantRequest
  /** Only used in build mode; pass [] or omit for bulk_change */
  relevantBits?: BitContext[]
}

export async function callAssistant(options: AssistantProviderCallOptions): Promise<AssistantResult> {
  const { request, relevantBits = [] } = options
  const client = getClient()

  const userContent =
    request.mode === 'build'
      ? buildUserMessage(request.prompt, relevantBits)
      : buildBulkChangeMessage(request.prompt, request.currentAvatar ?? [])

  const response = await client.messages.create({
    model: 'claude-haiku-4-5',
    max_tokens: 2048,
    system: [
      {
        type: 'text',
        text: AVATAR_ASSISTANT_SYSTEM_PROMPT,
        // Cache the static system prompt — ~1800 tokens, stable across all requests.
        // First request pays the write cost; subsequent requests pay ~0.1x read cost.
        cache_control: { type: 'ephemeral' },
      },
    ],
    messages: [{ role: 'user', content: userContent }],
  })

  const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === 'text')
  if (!textBlock) {
    throw new Error('No text block in assistant response')
  }

  // Log cache efficiency in dev
  if (process.env.NODE_ENV === 'development') {
    const usage = response.usage as any
    console.log('[assistant] tokens:', {
      input: usage.input_tokens,
      cacheWrite: usage.cache_creation_input_tokens ?? 0,
      cacheRead: usage.cache_read_input_tokens ?? 0,
      output: usage.output_tokens,
    })
  }

  return parseAssistantResponse(textBlock.text)
}
