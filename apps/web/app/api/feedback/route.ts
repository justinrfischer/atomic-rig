/**
 * POST /api/feedback
 *
 * Saves a feedback submission from an authenticated user.
 * Auth required — returns 401 if not signed in.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdmin } from '@/lib/supabase'

const VALID_CATEGORIES = ['bug', 'feature', 'design', 'general'] as const
type Category = (typeof VALID_CATEGORIES)[number]

export async function POST(req: NextRequest) {
  const { userId } = await auth()
  if (!userId) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  let body: { category?: unknown; rating?: unknown; message?: unknown; page?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const category = typeof body.category === 'string' ? body.category : ''
  const message = typeof body.message === 'string' ? body.message.trim() : ''
  const page = typeof body.page === 'string' ? body.page.slice(0, 255) : null
  const ratingRaw = typeof body.rating === 'number' ? body.rating : null
  const rating =
    ratingRaw !== null && Number.isInteger(ratingRaw) && ratingRaw >= 1 && ratingRaw <= 5
      ? ratingRaw
      : null

  if (!VALID_CATEGORIES.includes(category as Category)) {
    return NextResponse.json(
      { error: `category must be one of: ${VALID_CATEGORIES.join(', ')}` },
      { status: 400 },
    )
  }

  if (!message || message.length < 3) {
    return NextResponse.json({ error: 'message must be at least 3 characters' }, { status: 400 })
  }

  if (message.length > 2000) {
    return NextResponse.json({ error: 'message must be under 2000 characters' }, { status: 400 })
  }

  const supabase = getSupabaseAdmin()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase.from('feedback') as any).insert({
    user_id: userId,
    category,
    rating,
    message,
    page,
  })

  if (error) {
    console.error('[feedback] Supabase insert error:', error)
    return NextResponse.json({ error: 'Failed to save feedback' }, { status: 500 })
  }

  return NextResponse.json({ success: true }, { status: 201 })
}
