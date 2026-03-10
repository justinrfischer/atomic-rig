/**
 * POST /api/share
 *
 * Accepts a multipart/form-data upload with the avatar highlight file,
 * stores it in Supabase Storage, inserts an `avatar_shares` record,
 * and returns the public share URL.
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'

export const runtime = 'nodejs'
export const maxDuration = 60

const BUCKET = 'avatar-shares'
const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://atomicrig.io'

export async function POST(request: NextRequest) {
  try {
    // ── Auth ──────────────────────────────────────────────────────────────
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    // ── Parse body ────────────────────────────────────────────────────────
    const formData = await request.formData()
    const file = formData.get('file') as File | null
    const format = (formData.get('format') as string | null) ?? 'webm'
    const caption = (formData.get('caption') as string | null) ?? ''
    const avatarId = formData.get('avatarId') as string | null

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    if (!['webm', 'png'].includes(format)) {
      return NextResponse.json({ error: 'Invalid format' }, { status: 400 })
    }

    const supabase = getSupabaseAdmin()

    // ── Generate short share ID ───────────────────────────────────────────
    const shareId = crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    const ext = format === 'png' ? 'png' : 'webm'
    const contentType = format === 'png' ? 'image/png' : 'video/webm'
    const storagePath = `${userId}/${shareId}.${ext}`

    // ── Upload to Supabase Storage ────────────────────────────────────────
    const buffer = await file.arrayBuffer()
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(storagePath, buffer, {
        contentType,
        upsert: false,
      })

    if (uploadError) {
      console.error('[share] Storage upload error:', uploadError)
      return NextResponse.json({ error: `Upload failed: ${uploadError.message}` }, { status: 500 })
    }

    const { data: urlData } = supabase.storage.from(BUCKET).getPublicUrl(storagePath)
    const mediaUrl = urlData.publicUrl

    // ── For video: also capture a PNG thumbnail (first frame not possible
    //    server-side, so we skip for now and set thumbnail = mediaUrl for PNG
    //    or the first-submitted preview image for webm)
    const thumbnailUrl = format === 'png' ? mediaUrl : ''

    // ── Verify avatarId actually exists in the avatars table ─────────────
    // Zustand gives us a local UUID even for unsaved avatars, so we must
    // confirm the row exists before using it as an FK value.
    let resolvedAvatarId: string | null = null
    if (avatarId) {
      const { data: avatarRow } = await (supabase as any)
        .from('avatars')
        .select('id')
        .eq('id', avatarId)
        .eq('user_id', userId)
        .maybeSingle()
      resolvedAvatarId = avatarRow?.id ?? null
    }

    // ── Insert DB record ──────────────────────────────────────────────────
    const { error: dbError } = await (supabase as any)
      .from('avatar_shares')
      .insert({
        id: shareId,
        user_id: userId,
        avatar_id: resolvedAvatarId,
        format,
        media_url: mediaUrl,
        thumbnail_url: thumbnailUrl,
        caption: caption.slice(0, 120),
        published: true,
      })

    if (dbError) {
      // Clean up the uploaded file
      await supabase.storage.from(BUCKET).remove([storagePath]).catch(() => {})
      console.error('[share] DB insert error:', dbError)
      return NextResponse.json({ error: `Database error: ${dbError.message}` }, { status: 500 })
    }

    const shareUrl = `${BASE_URL}/share/${shareId}`

    return NextResponse.json({ shareId, shareUrl, mediaUrl }, { status: 201 })
  } catch (err) {
    console.error('[share] Unexpected error:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unexpected error' },
      { status: 500 },
    )
  }
}
