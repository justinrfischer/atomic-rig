/**
 * API Route: Bit Collection by ID
 * 
 * GET    /api/bit-collections/[id]  - Get full collection data
 * PUT    /api/bit-collections/[id]  - Update a collection
 * DELETE /api/bit-collections/[id]  - Delete a collection
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'

// GET /api/bit-collections/[id] - Get full collection data
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId(request)
    const { id } = await params

    const supabase = getSupabaseAdmin()
    const { data: collection, error } = await supabase
      .from('bit_collections')
      .select('*')
      .eq('id', id)
      .single()

    if (error) {
      console.error('[bit-collections API] Get error:', error)
      return NextResponse.json({ error: 'Collection not found' }, { status: 404 })
    }

    if (!collection) {
      console.error('[bit-collections API] No collection returned from DB for id:', id)
      return NextResponse.json({ error: 'Collection not found' }, { status: 404 })
    }

    console.log('[bit-collections API] GET collection:', {
      id,
      hasData: !!(collection as any).data,
      dataType: typeof (collection as any).data,
      dataKeys: (collection as any).data ? Object.keys((collection as any).data) : 'no data'
    })

    // Reading a collection is open to any authenticated user — applying bits/collections
    // to an avatar is always allowed. Purchase and ownership gates apply at save/export time.
    // Starter collections are also readable without auth (mirrors the public /catalog endpoint).
    if (!userId && !(collection as any).is_starter) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    return NextResponse.json({ collection })
  } catch (error) {
    console.error('[bit-collections API] Get error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PUT /api/bit-collections/[id] - Update a collection
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId(request)
    const supabase = getSupabaseAdmin()
    const { id } = await params

    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const body = await request.json()
    const { name, description, data, tags, thumbnail_url } = body

    // Build update object (only include provided fields)
    const updateObj: Record<string, any> = {}
    if (name !== undefined) updateObj.name = name
    if (description !== undefined) updateObj.description = description
    if (tags !== undefined) updateObj.tags = tags
    if (thumbnail_url !== undefined) updateObj.thumbnail_url = thumbnail_url
    if (data !== undefined) {
      updateObj.data = data
      updateObj.root_bone = data.rootBone || null
      updateObj.bit_count = data.bits?.length || 0
    }

    const { data: collection, error } = await supabase
      .from('bit_collections')
      // @ts-ignore - Admin client doesn't have table schema types
      .update(updateObj)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single()

    if (error) {
      // Handle unique constraint violation on name update
      if (error.code === '23505') {
        return NextResponse.json(
          { error: `A collection named "${name}" already exists.` },
          { status: 409 }
        )
      }
      console.error('[bit-collections API] Update error:', error)
      return NextResponse.json({ error: 'Failed to update collection' }, { status: 500 })
    }

    return NextResponse.json({ collection })
  } catch (error) {
    console.error('[bit-collections API] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/bit-collections/[id] - Delete a collection
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId(request)
    const { id } = await params

    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    const supabase = getSupabaseAdmin()
    const { error } = await supabase
      .from('bit_collections')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)

    if (error) {
      console.error('[bit-collections API] Delete error:', error)
      return NextResponse.json({ error: 'Failed to delete collection' }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[bit-collections API] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
