/**
 * API Route: AI Avatar Assistant
 *
 * POST /api/assistant
 *   Generates avatar actions (add bits, change materials, remove bits) from
 *   a natural language prompt. Gated to Pro+ subscribers.
 *
 * Body: AssistantRequest (see lib/ai/types.ts)
 * Response: AssistantApiResponse
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { hasRequiredTier } from '@/lib/auth'
import { searchBitsForPrompt } from '@/lib/ai/catalogSearch'
import { callAssistant } from '@/lib/ai/assistantProvider'
import type { AssistantRequest, AssistantApiResponse } from '@/lib/ai/types'

const MAX_PROMPT_LENGTH = 500
const MAX_AVATAR_BITS = 200

export async function POST(request: NextRequest): Promise<NextResponse<AssistantApiResponse>> {
  // Auth check
  const { userId, sessionClaims } = await auth()
  if (!userId) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 })
  }

  // Tier gate — Pro+ only
  if (!hasRequiredTier(sessionClaims as Record<string, unknown>, 'pro')) {
    return NextResponse.json(
      { success: false, error: 'The AI assistant requires a Pro subscription.' },
      { status: 403 }
    )
  }

  // Parse body
  let body: AssistantRequest
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 })
  }

  // Validate
  if (!body.prompt || typeof body.prompt !== 'string') {
    return NextResponse.json({ success: false, error: 'prompt is required' }, { status: 400 })
  }
  if (body.prompt.length > MAX_PROMPT_LENGTH) {
    return NextResponse.json(
      { success: false, error: `Prompt must be ${MAX_PROMPT_LENGTH} characters or less` },
      { status: 400 }
    )
  }
  if (body.mode !== 'build' && body.mode !== 'bulk_change') {
    return NextResponse.json(
      { success: false, error: 'mode must be "build" or "bulk_change"' },
      { status: 400 }
    )
  }
  if (body.mode === 'bulk_change') {
    if (!Array.isArray(body.currentAvatar) || body.currentAvatar.length === 0) {
      return NextResponse.json(
        { success: false, error: 'currentAvatar is required for bulk_change mode' },
        { status: 400 }
      )
    }
    if (body.currentAvatar.length > MAX_AVATAR_BITS) {
      return NextResponse.json(
        { success: false, error: `Avatar has too many bits (max ${MAX_AVATAR_BITS})` },
        { status: 400 }
      )
    }
  }

  try {
    // RAG: find relevant bits (only needed for build mode)
    const relevantBits =
      body.mode === 'build' ? await searchBitsForPrompt(body.prompt) : []

    // Call Claude Haiku
    const result = await callAssistant({ request: body, relevantBits })

    return NextResponse.json({ success: true, result })
  } catch (error) {
    console.error('[assistant] Error:', error)
    const message = error instanceof Error ? error.message : 'Assistant unavailable'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
