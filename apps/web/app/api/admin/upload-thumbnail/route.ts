/**
 * Admin API: Upload a generated thumbnail and write the URL back to the DB.
 *
 * POST /api/admin/upload-thumbnail
 *   FormData fields:
 *     type       'bit' | 'collection'
 *     id         UUID of the row to update
 *     thumbnail  PNG File
 *
 * For 'bit':        stores at thumbnails/user-bits/{userId}/{id}.png
 *                   updates bits.thumbnail_path
 * For 'collection': stores at thumbnails/collections/{userId}/{id}.png
 *                   updates bit_collections.thumbnail_url
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdmin } from '@/lib/supabase'

export const runtime = 'nodejs'
export const maxDuration = 60

export async function POST(request: NextRequest) {
  const authResult = await requireAdminAuth()
  if (authResult instanceof NextResponse) return authResult
  const { userId } = authResult

  try {
    const formData = await request.formData()
    const type = formData.get('type') as string
    const id   = formData.get('id')   as string
    const file = formData.get('thumbnail') as File | null

    if (!type || !id || !file) {
      return NextResponse.json({ error: 'Missing type, id, or thumbnail' }, { status: 400 })
    }
    if (type !== 'bit' && type !== 'collection') {
      return NextResponse.json({ error: 'type must be "bit" or "collection"' }, { status: 400 })
    }

    const supabase = getSupabaseAdmin()

    // --- Upload file to storage ---
    const folder = type === 'bit' ? `user-bits/${userId}` : `collections/${userId}`
    const storagePath = `${folder}/${id}.png`

    const { error: uploadError } = await supabase.storage
      .from('thumbnails')
      .upload(storagePath, file, { contentType: 'image/png', upsert: true })

    if (uploadError) {
      console.error('[upload-thumbnail] Storage error:', uploadError)
      return NextResponse.json({ error: `Storage upload failed: ${uploadError.message}` }, { status: 500 })
    }

    const { data: { publicUrl } } = supabase.storage
      .from('thumbnails')
      .getPublicUrl(storagePath)

    // --- Write URL back to DB ---
    if (type === 'bit') {
      const { error: dbError } = await (supabase as any)
        .from('bits')
        .update({ thumbnail_path: publicUrl })
        .eq('id', id)
        .eq('user_id', userId)

      if (dbError) {
        console.error('[upload-thumbnail] bits DB error:', dbError)
        return NextResponse.json({ error: 'DB update failed' }, { status: 500 })
      }
    } else {
      const { error: dbError } = await (supabase as any)
        .from('bit_collections')
        .update({ thumbnail_url: publicUrl })
        .eq('id', id)
        .eq('user_id', userId)

      if (dbError) {
        console.error('[upload-thumbnail] bit_collections DB error:', dbError)
        return NextResponse.json({ error: 'DB update failed' }, { status: 500 })
      }
    }

    return NextResponse.json({ success: true, url: publicUrl })
  } catch (err) {
    console.error('[upload-thumbnail] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
