/**
 * API Route: AI Avatar Critique
 *
 * POST /api/assistant/critique
 *   Evaluates a viewport screenshot against the original build prompt.
 *   Returns quality scores, issue_type, optional bulk-change actions,
 *   and a made_progress flag. Gated to Pro+ subscribers.
 *
 * Body: CritiqueRequest (see lib/ai/critiqueTypes.ts)
 * Response: CritiqueApiResponse
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { hasRequiredTier } from '@/lib/auth'
import { callCritique, computeMadeProgress } from '@/lib/ai/critiqueProvider'
import { validateAssistantResult } from '@/lib/ai/actionValidator'
import type { CritiqueRequest, CritiqueApiResponse } from '@/lib/ai/critiqueTypes'

const MAX_PROMPT_LENGTH = 500
const MAX_AVATAR_BITS = 200
// ~1.5 MB base64 JPEG — enough for a 1024×1024 screenshot
const MAX_IMAGE_BYTES = 1_500_000

export async function POST(request: NextRequest): Promise<NextResponse<CritiqueApiResponse>> {
  const { userId, sessionClaims } = await auth()
  if (!userId) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 })
  }

  if (!hasRequiredTier(sessionClaims as Record<string, unknown>, 'pro')) {
    return NextResponse.json(
      { success: false, error: 'The AI assistant requires a Pro subscription.' },
      { status: 403 },
    )
  }

  let body: CritiqueRequest
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 })
  }

  if (!body.prompt || typeof body.prompt !== 'string' || body.prompt.length > MAX_PROMPT_LENGTH) {
    return NextResponse.json(
      { success: false, error: `prompt is required and must be ${MAX_PROMPT_LENGTH} characters or less` },
      { status: 400 },
    )
  }
  if (!body.imageBase64 || typeof body.imageBase64 !== 'string') {
    return NextResponse.json({ success: false, error: 'imageBase64 is required' }, { status: 400 })
  }
  if (body.imageBase64.length > MAX_IMAGE_BYTES) {
    return NextResponse.json({ success: false, error: 'Image too large' }, { status: 400 })
  }
  if (!Array.isArray(body.currentAvatar) || body.currentAvatar.length > MAX_AVATAR_BITS) {
    return NextResponse.json(
      { success: false, error: `currentAvatar must be an array of at most ${MAX_AVATAR_BITS} bits` },
      { status: 400 },
    )
  }

  if (
    body.previousScore !== undefined &&
    (typeof body.previousScore !== 'number' || body.previousScore < 0 || body.previousScore > 1)
  ) {
    return NextResponse.json(
      { success: false, error: 'previousScore must be a number between 0 and 1' },
      { status: 400 },
    )
  }

  try {
    const result = await callCritique({
      prompt: body.prompt,
      imageBase64: body.imageBase64,
      currentAvatar: body.currentAvatar,
    })

    if (result.actions && result.actions.length > 0) {
      const { actions, dropped } = validateAssistantResult(
        { actions: result.actions, explanation: result.critique_text },
        { relevantBits: [], currentAvatar: body.currentAvatar },
      )
      if (dropped.length > 0) {
        console.warn(`[critique] Dropped ${dropped.length} invalid actions`)
      }
      result.actions = actions
    }

    const made_progress = computeMadeProgress(result.quality_score, body.previousScore)

    return NextResponse.json({
      success: true,
      result: { ...result, made_progress },
    })
  } catch (error) {
    console.error('[critique] Error:', error)
    const message = error instanceof Error ? error.message : 'Critique unavailable'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
