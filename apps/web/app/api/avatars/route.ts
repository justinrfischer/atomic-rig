import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin, type Avatar } from '@/lib/supabase'

// GET /api/avatars - List user's avatars
export async function GET(request: NextRequest) {
  try {
    const { userId } = await auth()
    
    if (!userId) {
      return NextResponse.json({ error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' }, { status: 401 })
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
    const { userId } = await auth()
    
    if (!userId) {
      return NextResponse.json({ error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' }, { status: 401 })
    }

    const body = await request.json()
    const { name, description, data, thumbnail_url, is_public } = body

    if (!name || !data) {
      return NextResponse.json({ error: 'Name and data are required' }, { status: 400 })
    }

    const { data: avatar, error } = await getSupabaseAdmin()
      .from('avatars')
      .insert({
        user_id: userId,
        name,
        description: description || null,
        data,
        thumbnail_url: thumbnail_url || null,
        is_public: is_public || false
      })
      .select()
      .single() as { data: Avatar | null, error: unknown }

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
