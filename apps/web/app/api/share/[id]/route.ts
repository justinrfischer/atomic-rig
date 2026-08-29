/**
 * GET   /api/share/[id] — public, returns share metadata
 * PATCH /api/share/[id] — public, atomically increments view_count only
 *   (intentionally unauthenticated: the share page fires this for logged-out
 *   viewers too; it can only bump a non-sensitive counter via RPC, never
 *   read or mutate anything else, so no auth check is required)
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'

export const runtime = 'nodejs'

// ---------------------------------------------------------------------------
// GET — public
// ---------------------------------------------------------------------------

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params

  try {
    const supabase = getSupabaseAdmin()

    const { data, error } = await (supabase as any)
      .from('avatar_shares')
      .select('id, user_id, avatar_id, format, media_url, thumbnail_url, caption, created_at, view_count')
      .eq('id', id)
      .eq('published', true)
      .single()

    if (error || !data) {
      return NextResponse.json({ error: 'Share not found' }, { status: 404 })
    }

    // Fetch creator username from Clerk metadata (best-effort)
    let username = 'Anonymous'
    try {
      const res = await fetch(
        `https://api.clerk.com/v1/users/${data.user_id}`,
        { headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` } },
      )
      if (res.ok) {
        const clerkUser = await res.json()
        username =
          clerkUser.username ??
          clerkUser.first_name ??
          clerkUser.email_addresses?.[0]?.email_address?.split('@')[0] ??
          'Anonymous'
      }
    } catch {
      // non-fatal
    }

    // Omit user_id from the public response — expose username only
    const { user_id: _userId, ...publicData } = data
    return NextResponse.json({ ...publicData, username })
  } catch (err) {
    console.error('[share/id GET]', err)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

// ---------------------------------------------------------------------------
// PATCH — increment view_count (called by the share page, fire-and-forget)
// ---------------------------------------------------------------------------

export async function PATCH(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params

  try {
    const supabase = getSupabaseAdmin()

    // Use raw SQL RPC for atomic increment (avoids read-modify-write race)
    await (supabase as any).rpc('increment_share_views', { share_id: id })

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[share/id PATCH]', err)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
