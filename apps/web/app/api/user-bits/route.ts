/**
 * API Route: Get User Bits
 * 
 * Returns custom bits uploaded by the authenticated user.
 * GET /api/user-bits
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'

function groupBy<T>(arr: T[], key: (item: T) => string): Record<string, T[]> {
  return arr.reduce<Record<string, T[]>>((acc, item) => {
    const k = key(item)
    ;(acc[k] ??= []).push(item)
    return acc
  }, {})
}

export async function GET(request: NextRequest) {
  try {
    // Get authenticated user
    const userId = await getAuthenticatedUserId(request)

    console.log('[user-bits API] userId:', userId)

    if (!userId) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 })
    }
    
    // Get admin client
    const supabaseAdmin = getSupabaseAdmin()
    
    // Query user's bits — exclude starter bits (they belong in the Starter Set section, not My Uploads)
    const { data, error } = await (supabaseAdmin as any)
      .from('bits')
      .select('*')
      .eq('user_id', userId)
      .eq('is_approved', true)
      .eq('is_starter', false)
      .order('upload_date', { ascending: false })
    
    console.log('[user-bits API] Query result - rows:', data?.length, 'error:', error)
    if (data && data.length > 0) {
      console.log('[user-bits API] First bit:', {
        name: data[0].name,
        has_thumbnail: !!data[0].thumbnail_path,
        thumbnail_path: data[0].thumbnail_path
      })
    }
    
    if (error) {
      console.error('Error fetching user bits:', error)
      return NextResponse.json(
        { error: 'Failed to fetch bits' },
        { status: 500 }
      )
    }
    
    // Helper: extract bucket and relative path from a stored path value.
    // Handles full URLs (legacy) and "bucket:path" or plain relative paths.
    const resolveStoragePath = (raw: string, defaultBucket: string): { bucket: string; path: string } => {
      // Full Supabase public URL — extract bucket and relative path
      const publicMatch = raw.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)/)
      if (publicMatch) return { bucket: publicMatch[1], path: publicMatch[2] }

      // "bucket:relative/path" format
      if (raw.includes(':') && !raw.startsWith('http')) {
        const [bucket, ...rest] = raw.split(':')
        return { bucket, path: rest.join(':') }
      }

      // Legacy split approach for older rows
      for (const bucket of [defaultBucket, 'user-uploads', 'generated-models', 'thumbnails']) {
        const marker = `/${bucket}/`
        const idx = raw.indexOf(marker)
        if (idx >= 0) return { bucket, path: raw.substring(idx + marker.length) }
      }

      // Plain relative path — use default bucket
      return { bucket: defaultBucket, path: raw }
    }

    // Batch-sign all model and thumbnail URLs in 2 round trips instead of 2N.
    // Group paths by bucket so we can call createSignedUrls (plural) once per bucket.

    const modelPaths: { index: number; bucket: string; path: string }[] = []
    const thumbPaths: { index: number; bucket: string; path: string }[] = []

    ;(data || []).forEach((row: any, i: number) => {
      if (row.model_path) {
        const { bucket, path } = resolveStoragePath(row.model_path, 'user-uploads')
        modelPaths.push({ index: i, bucket, path })
      }
      if (row.thumbnail_path) {
        const { bucket, path } = resolveStoragePath(row.thumbnail_path, 'thumbnails')
        thumbPaths.push({ index: i, bucket, path })
      }
    })

    // Sign models grouped by bucket (almost always all 'user-uploads')
    const modelSignedUrls = new Map<number, string>()
    const modelByBucket = groupBy(modelPaths, (p) => p.bucket)
    await Promise.all(
      Object.entries(modelByBucket).map(async ([bucket, entries]) => {
        const { data: signed } = await supabaseAdmin.storage
          .from(bucket)
          .createSignedUrls(entries.map((e) => e.path), 604800)
        ;(signed || []).forEach((result: any, i: number) => {
          if (result.signedUrl) modelSignedUrls.set(entries[i].index, result.signedUrl)
        })
      })
    )

    // Sign thumbnails grouped by bucket (almost always all 'thumbnails')
    const thumbSignedUrls = new Map<number, string>()
    const thumbByBucket = groupBy(thumbPaths, (p) => p.bucket)
    await Promise.all(
      Object.entries(thumbByBucket).map(async ([bucket, entries]) => {
        const { data: signed } = await supabaseAdmin.storage
          .from(bucket)
          .createSignedUrls(entries.map((e) => e.path), 604800)
        ;(signed || []).forEach((result: any, i: number) => {
          if (result.signedUrl) thumbSignedUrls.set(entries[i].index, result.signedUrl)
        })
      })
    )

    const bits = (data || []).map((row: any, i: number) => ({
      id: row.id,
      name: row.name,
      modelPath: modelSignedUrls.get(i) || row.model_path,
      category: row.category || 'details',
      attachmentType: 'any',
      description: row.description || '',
      thumbnailPath: thumbSignedUrls.get(i) || null,
      tags: row.tags || [],
      preferredJointTypes: row.preferred_joint_types || [],
      isCustom: true,
      boundingBox: row.bounding_box,
      vertexCount: row.vertex_count,
    }))
    
    return NextResponse.json({ bits })
    
  } catch (error) {
    console.error('User bits API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
