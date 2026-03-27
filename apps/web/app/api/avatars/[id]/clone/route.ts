/**
 * POST /api/avatars/[id]/clone
 *
 * Duplicate an avatar as a snapshot/rollback point.
 * Body (optional): { name?: string }
 * Returns: { avatar } — the newly created copy.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId(request)
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id } = await params
    const supabase = getSupabaseAdmin()

    // Fetch the source avatar, verifying ownership
    const { data: source, error: fetchError } = await supabase
      .from('avatars')
      .select('*')
      .eq('id', id)
      .single()

    if (fetchError || !source) {
      return NextResponse.json({ error: 'Avatar not found' }, { status: 404 })
    }
    if ((source as any).user_id !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json().catch(() => ({}))
    const cloneName = (body.name as string | undefined) ?? `${(source as any).name} (Copy)`

    const { data: clone, error: insertError } = await (supabase as any)
      .from('avatars')
      .insert({
        user_id: userId,
        name: cloneName,
        description: (source as any).description ?? null,
        data: (source as any).data ?? { bits: [] },
        thumbnail_url: (source as any).thumbnail_url ?? null,
        is_public: false,
      })
      .select()
      .single()

    if (insertError || !clone) {
      console.error('[avatars/[id]/clone POST] DB error:', insertError)
      return NextResponse.json({ error: 'Failed to clone avatar' }, { status: 500 })
    }

    return NextResponse.json({ avatar: clone }, { status: 201 })
  } catch (err) {
    console.error('[avatars/[id]/clone POST] Error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
