/**
 * GET /api/export-link
 *
 * Returns an editor URL for opening an avatar for GLB export.
 * Query param: ?avatarId=<id>
 * Auth: getAuthenticatedUserId — must own the avatar.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'

export async function GET(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const avatarId = searchParams.get('avatarId')

    if (!avatarId) {
      return NextResponse.json({ error: 'avatarId query param required' }, { status: 400 })
    }

    const supabase = getSupabaseAdmin()
    const { data: avatar, error } = await supabase
      .from('avatars')
      .select('id, user_id')
      .eq('id', avatarId)
      .single()

    if (error || !avatar) {
      return NextResponse.json({ error: 'Avatar not found' }, { status: 404 })
    }

    if ((avatar as any).user_id !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ?? 'http://localhost:3000'
    const url = `${baseUrl}/editor?avatarId=${avatarId}`

    return NextResponse.json({ url })
  } catch (error) {
    console.error('[export-link] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
