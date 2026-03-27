import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdminAny as getSupabaseAdmin, type Avatar } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'
import { normalizeAvatarBitsTransforms } from '@/lib/transformNormalize'

// GET /api/avatars - List user's avatars
export async function GET(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId(request)

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data, error } = await getSupabaseAdmin()
      .from('avatars')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }) as { data: Avatar[] | null, error: unknown }

    if (error) {
      console.error('Supabase error:', error)
      return NextResponse.json({ error: 'Failed to fetch avatars' }, { status: 500 })
    }

    return NextResponse.json({ avatars: data })
  } catch (error) {
    console.error('API error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/avatars - Create new avatar
export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId(request)

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { id, name, description, data, thumbnail_url, is_public } = body

    if (!name || !data) {
      return NextResponse.json({ error: 'Name and data are required' }, { status: 400 })
    }

    // If the client supplies an `id` (cloud sync from editor), upsert so repeated saves
    // don't create duplicate rows. Without `id`, a fresh row is inserted as before.
    const record: Record<string, unknown> = {
      user_id: userId,
      name,
      description: description || null,
      data: normalizeAvatarBitsTransforms(data),
      thumbnail_url: thumbnail_url || null,
      is_public: is_public || false,
    }
    if (id) record.id = id

    const query = id
      ? (getSupabaseAdmin() as any).from('avatars').upsert(record, { onConflict: 'id' }).select().single()
      : (getSupabaseAdmin() as any).from('avatars').insert(record).select().single()

    const { data: avatar, error } = await query as { data: Avatar | null, error: unknown }

    if (error || !avatar) {
      console.error('Supabase error:', error)
      return NextResponse.json({ error: 'Failed to create avatar' }, { status: 500 })
    }

    return NextResponse.json({ avatar }, { status: 201 })
  } catch (error) {
    console.error('API error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
