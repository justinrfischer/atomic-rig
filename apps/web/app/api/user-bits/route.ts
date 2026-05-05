/**
 * API Route: Get User Bits
 * 
 * Returns custom bits uploaded by the authenticated user.
 * GET /api/user-bits
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'
import { resolveStoragePath } from '@/lib/storageUtils'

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
    
    // Batch-sign all URLs in 2 concurrent round trips (one per asset type).
    const modelPaths: { index: number; bucket: string; path: string }[] = []
    const thumbPaths: { index: number; bucket: string; path: string }[] = []

    ;(data || []).forEach((row: any, i: number) => {
      if (row.model_path) modelPaths.push({ index: i, ...resolveStoragePath(row.model_path, 'user-uploads') })
      if (row.thumbnail_path) thumbPaths.push({ index: i, ...resolveStoragePath(row.thumbnail_path, 'thumbnails') })
    })

    async function signBatch(paths: typeof modelPaths): Promise<Map<number, string>> {
      const urls = new Map<number, string>()
      await Promise.all(
        Object.entries(groupBy(paths, (p) => p.bucket)).map(async ([bucket, entries]) => {
          const { data: signed } = await supabaseAdmin.storage
            .from(bucket)
            .createSignedUrls(entries.map((e) => e.path), 604800)
          ;(signed || []).forEach((result: any, i: number) => {
            if (result.signedUrl) urls.set(entries[i].index, result.signedUrl)
          })
        }),
      )
      return urls
    }

    const [modelSignedUrls, thumbSignedUrls] = await Promise.all([
      signBatch(modelPaths),
      signBatch(thumbPaths),
    ])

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
