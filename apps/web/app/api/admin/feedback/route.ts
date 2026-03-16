/**
 * GET /api/admin/feedback
 *
 * Returns all feedback submissions, newest first.
 * Admin only.
 */

import { NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function GET() {
  const authResult = await requireAdminAuth()
  if (authResult instanceof NextResponse) return authResult

  const supabase = getSupabaseAdmin()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from('feedback') as any)
    .select('id, user_id, category, rating, message, page, created_at')
    .order('created_at', { ascending: false })
    .limit(500)

  if (error) {
    console.error('[admin/feedback] Supabase error:', error)
    return NextResponse.json({ error: 'Failed to fetch feedback' }, { status: 500 })
  }

  return NextResponse.json({ feedback: data ?? [], total: data?.length ?? 0 })
}
