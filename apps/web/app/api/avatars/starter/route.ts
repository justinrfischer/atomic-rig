/**
 * Public API: Starter Avatars
 *
 * GET /api/avatars/starter
 *   Returns all avatars marked as is_starter=true, ordered by display_order
 *   then created_at. No auth required — used by the onboarding seeding flow.
 */

import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function GET() {
  const supabase = getSupabaseAdmin()

  const { data, error } = await (supabase as any)
    .from('avatars')
    .select(
      `id, name, description, thumbnail_url, data, display_order, created_at`
    )
    .eq('is_starter', true)
    .eq('is_public', true)
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[avatars/starter] DB error:', error)
    return NextResponse.json({ error: 'Failed to fetch starter avatars' }, { status: 500 })
  }

  return NextResponse.json({ avatars: data ?? [] })
}
