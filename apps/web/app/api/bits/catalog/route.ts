import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { getSupabaseAdmin } from '@/lib/supabase'

// Shared with /api/user-bits — extracts bucket + relative path from any stored path format.
function resolveStoragePath(raw: string, defaultBucket: string): { bucket: string; path: string } {
  // Full Supabase public URL
  const publicMatch = raw.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)/)
  if (publicMatch) return { bucket: publicMatch[1], path: publicMatch[2] }

  // "bucket:relative/path" format
  if (raw.includes(':') && !raw.startsWith('http')) {
    const [bucket, ...rest] = raw.split(':')
    return { bucket, path: rest.join(':') }
  }

  // Legacy split approach
  for (const bucket of [defaultBucket, 'user-uploads', 'generated-models', 'thumbnails']) {
    const marker = `/${bucket}/`
    const idx = raw.indexOf(marker)
    if (idx >= 0) return { bucket, path: raw.substring(idx + marker.length) }
  }

  return { bucket: defaultBucket, path: raw }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const category = searchParams.get('category')
    const tagsParam = searchParams.get('tags')
    const filterTags = tagsParam ? tagsParam.split(',').map((t) => t.trim()).filter(Boolean) : []

    // ── DB starter bits — only what the admin has explicitly selected ────────
    const supabase = getSupabaseAdmin()
    let query = (supabase as any)
      .from('bits')
      .select(
        `id, name, description, category, tags, thumbnail_path, model_path,
         is_starter, display_order, vertex_count, upload_date`
      )
      .eq('is_starter', true)
      .order('display_order', { ascending: true })
      .order('upload_date', { ascending: false })

    if (category) {
      query = query.eq('category', category)
    }
    if (filterTags.length > 0) {
      query = query.overlaps('tags', filterTags)
    }

    const { data: dbBits, error } = await query

    if (error) {
      console.error('[bits/catalog] DB error:', error)
      return NextResponse.json({ error: 'Failed to fetch catalog' }, { status: 500 })
    }

    if (!dbBits?.length) {
      return NextResponse.json({ bits: [] })
    }

    const catalogDir = path.join(process.cwd(), 'public', 'models', 'bits', 'catalog')

    // Resolve model_path: use bundled /public file when available, else fall back to signed URL.
    const bits = await Promise.all(
      dbBits.map(async (bit: any) => {
        let model_path = bit.model_path
        let thumbnail_path = bit.thumbnail_path

        if (model_path) {
          const localFile = path.join(catalogDir, `${bit.id}.glb`)
          if (fs.existsSync(localFile)) {
            model_path = `/models/bits/catalog/${bit.id}.glb`
          } else {
            const { bucket, path: storagePath } = resolveStoragePath(model_path, 'user-uploads')
            const { data } = await supabase.storage.from(bucket).createSignedUrl(storagePath, 604800)
            if (data?.signedUrl) model_path = data.signedUrl
          }
        }

        if (thumbnail_path) {
          const { bucket, path: storagePath } = resolveStoragePath(thumbnail_path, 'thumbnails')
          const { data } = await supabase.storage.from(bucket).createSignedUrl(storagePath, 604800)
          if (data?.signedUrl) thumbnail_path = data.signedUrl
        }

        return { ...bit, model_path, thumbnail_path }
      })
    )

    return NextResponse.json({ bits })
  } catch (error) {
    console.error('[bits/catalog] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
