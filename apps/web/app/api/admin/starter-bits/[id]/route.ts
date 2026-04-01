/**
 * Admin API: Update a single bit's settings
 *
 * PATCH /api/admin/starter-bits/[id]
 *   Body (all fields optional):
 *     name          string
 *     description   string | null
 *     category      string
 *     tags          string[]
 *     is_public     boolean
 *     is_starter    boolean
 *     display_order number
 *
 * Access: admin role only.  The bit must also be owned by the admin user
 * (extra safety — an admin cannot modify another user's bits here).
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAdminAuth()
  if (authResult instanceof NextResponse) return authResult
  const { userId } = authResult

  const { id } = await params

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const allowed = ['name', 'description', 'category', 'tags', 'is_public', 'is_starter', 'display_order']
  const updates: Record<string, unknown> = {}
  for (const key of allowed) {
    if (key in body) updates[key] = body[key]
  }

  // Marking a bit as a starter implicitly approves it
  if (updates.is_starter === true) {
    updates.is_approved = true
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 })
  }

  // Validate name if provided
  if ('name' in updates && (typeof updates.name !== 'string' || !(updates.name as string).trim())) {
    return NextResponse.json({ error: 'Name must be a non-empty string' }, { status: 400 })
  }

  // Validate tags if provided
  if ('tags' in updates && !Array.isArray(updates.tags)) {
    return NextResponse.json({ error: 'Tags must be an array' }, { status: 400 })
  }

  const supabase = getSupabaseAdmin()

  const { data, error } = await (supabase as any)
    .from('bits')
    .update(updates)
    .eq('id', id)
    .eq('user_id', userId) // ownership guard
    .select('id, name, description, category, tags, is_public, is_starter, display_order')
    .single()

  if (error) {
    console.error('[admin/starter-bits/[id]] DB error:', error)
    return NextResponse.json({ error: 'Failed to update bit' }, { status: 500 })
  }

  if (!data) {
    return NextResponse.json({ error: 'Bit not found or not owned by you' }, { status: 404 })
  }

  return NextResponse.json({ bit: data })
}
