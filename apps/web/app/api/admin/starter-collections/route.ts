/**
 * Admin API: Starter Bit Collections — list all collections owned by the admin account
 *
 * GET  /api/admin/starter-collections
 *   Returns all bit collections uploaded by the authenticated admin, sorted by
 *   display_order then created_at desc.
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
    .from('bit_collections')
    .select(
      `id, name, description, tags, thumbnail_url, root_bone,
       bit_count, is_public, is_approved, is_starter, display_order,
       created_at, updated_at`
    )
    .eq('user_id', userId)
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[admin/starter-collections] DB error:', error)
    return NextResponse.json({ error: 'Failed to fetch collections' }, { status: 500 })
  }

  return NextResponse.json({ collections: data ?? [] })
}
