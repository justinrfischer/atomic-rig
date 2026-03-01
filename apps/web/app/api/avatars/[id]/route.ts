import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin, type Avatar } from '@/lib/supabase'

// GET /api/avatars/[id] - Get single avatar
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId } = await auth()
    const { id } = await params

    const { data: avatar, error } = await getSupabaseAdmin()
      .from('avatars')
      .select('*')
      .eq('id', id)
      .single() as { data: Avatar | null, error: unknown }

    if (error || !avatar) {
      return NextResponse.json({ error: 'Avatar not found' }, { status: 404 })
    }

    // Check if user owns avatar or if it's public
    if (avatar.user_id !== userId && !avatar.is_public) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
    }

    return NextResponse.json({ avatar })
  } catch (error) {
    console.error('API error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PUT /api/avatars/[id] - Update avatar
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId } = await auth()
    const { id } = await params
    
    if (!userId) {
      return NextResponse.json({ error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' }, { status: 401 })
    }

    const body = await request.json()
    const { name, description, data, thumbnail_url, is_public } = body

    const { data: avatar, error } = await getSupabaseAdmin()
      .from('avatars')
      .update({
        name,
        description,
        data,
        thumbnail_url,
        is_public
      })
      .eq('id', id)
      .eq('user_id', userId) // Ensure user owns the avatar
      .select()
      .single() as { data: Avatar | null, error: unknown }

    if (error || !avatar) {
      console.error('Supabase error:', error)
      return NextResponse.json({ error: 'Failed to update avatar' }, { status: 500 })
    }

    return NextResponse.json({ avatar })
  } catch (error) {
    console.error('API error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/avatars/[id] - Delete avatar
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId } = await auth()
    const { id } = await params
    
    if (!userId) {
      return NextResponse.json({ error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' }, { status: 401 })
    }

    const { error } = await getSupabaseAdmin()
      .from('avatars')
      .delete()
      .eq('id', id)
      .eq('user_id', userId) // Ensure user owns the avatar

    if (error) {
      console.error('Supabase error:', error)
      return NextResponse.json({ error: 'Failed to delete avatar' }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('API error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
