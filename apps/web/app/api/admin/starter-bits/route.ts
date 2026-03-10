/**
 * Admin API: Starter Bits — list all bits owned by the admin account
 *
 * GET  /api/admin/starter-bits
 *   Returns all bits uploaded by the authenticated admin, sorted by
 *   display_order then upload_date desc.
 *
 * Access: admin role only (publicMetadata.role === 'admin')
 */

import { NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function GET() {
  const authResult = await requireAdminAuth()
  if (authResult instanceof NextResponse) return authResult
  const { userId } = authResult

  const supabase = getSupabaseAdmin()

  const { data, error } = await (supabase as any)
    .from('bits')
    .select(
      `id, name, description, category, tags, thumbnail_path,
       is_public, is_approved, is_starter, display_order,
       vertex_count, upload_date, created_at`
    )
    .eq('user_id', userId)
    .order('display_order', { ascending: true })
    .order('upload_date', { ascending: false })

  if (error) {
    console.error('[admin/starter-bits] DB error:', error)
    return NextResponse.json({ error: 'Failed to fetch bits' }, { status: 500 })
  }

  return NextResponse.json({ bits: data ?? [] })
}
