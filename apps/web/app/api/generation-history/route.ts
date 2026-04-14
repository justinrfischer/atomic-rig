/**
 * API Route: Generation History
 * 
 * GET /api/generation-history — Returns the user's past generation jobs.
 * Supports pagination via limit and offset query params.
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function GET(request: NextRequest) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' },
        { status: 401 }
      )
    }

    const { searchParams } = new URL(request.url)
    const limit = Math.min(Math.max(1, parseInt(searchParams.get('limit') || '20', 10)), 50)
    const offset = Math.max(0, parseInt(searchParams.get('offset') || '0', 10))

    const supabaseAdmin = getSupabaseAdmin()

    // Get total count
    const { count: total } = await supabaseAdmin
      .from('image_to_3d_jobs' as any)
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)

    // Get paginated jobs
    const { data: jobs, error } = await supabaseAdmin
      .from('image_to_3d_jobs' as any)
      .select('id, status, progress, quality, model_name, output_model_path, thumbnail_path, model_stats, error_message, created_at, completed_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1)

    if (error) {
      console.error('[generation-history API] Error:', error)
      return NextResponse.json(
        { success: false, error: 'Failed to fetch history' },
        { status: 500 }
      )
    }

    // Generate signed URLs for thumbnails of completed jobs
    const jobsWithUrls = await Promise.all(
      ((jobs || []) as any[]).map(async (job: any) => {
        let thumbnailUrl = null
        let modelUrl = null

        if (job.status === 'completed') {
          if (job.thumbnail_path) {
            const { data } = await supabaseAdmin.storage
              .from('thumbnails')
              .createSignedUrl(job.thumbnail_path, 604800) // 7 days
            thumbnailUrl = data?.signedUrl || null
          }
          if (job.output_model_path) {
            const { data } = await supabaseAdmin.storage
              .from('generated-models')
              .createSignedUrl(job.output_model_path, 604800) // 7 days
            modelUrl = data?.signedUrl || null
          }
        }

        return {
          id: job.id,
          status: job.status,
          progress: job.progress,
          quality: job.quality,
          modelName: job.model_name,
          modelUrl,
          thumbnailUrl,
          stats: job.model_stats,
          errorMessage: job.error_message,
          createdAt: job.created_at,
          completedAt: job.completed_at,
        }
      })
    )

    return NextResponse.json({
      success: true,
      jobs: jobsWithUrls,
      total: total || 0,
      limit,
      offset,
    })
  } catch (error) {
    console.error('[generation-history API] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
