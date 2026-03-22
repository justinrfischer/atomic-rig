/**
 * API Route: Job Status
 * 
 * GET /api/job-status/[jobId] — Returns the status of a generation job.
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' },
        { status: 401 }
      )
    }

    const { jobId } = await params

    if (!jobId) {
      return NextResponse.json(
        { success: false, error: 'Job ID is required' },
        { status: 400 }
      )
    }

    const supabaseAdmin = getSupabaseAdmin()

    const { data: job, error } = await supabaseAdmin
      .from('image_to_3d_jobs' as any)
      .select('*')
      .eq('id', jobId)
      .eq('user_id', userId)
      .single()

    if (error || !job) {
      return NextResponse.json(
        { success: false, error: 'Job not found' },
        { status: 404 }
      )
    }

    // Generate signed URLs for completed jobs
    let modelUrl = (job as any).output_model_path
    let thumbnailUrl = (job as any).thumbnail_path

    if ((job as any).status === 'completed') {
      // Helper: extract relative path if a full URL was stored (legacy jobs)
      const toRelativePath = (val: string | null, bucket: string): string | null => {
        if (!val) return null
        const publicPrefix = `/storage/v1/object/public/${bucket}/`
        const idx = val.indexOf(publicPrefix)
        if (idx >= 0) return val.substring(idx + publicPrefix.length)
        // Already a relative path
        if (!val.startsWith('http')) return val
        return null // Unrecognized format
      }

      const modelPath = toRelativePath((job as any).output_model_path, 'generated-models')
      if (modelPath) {
        const { data } = await supabaseAdmin.storage
          .from('generated-models')
          .createSignedUrl(modelPath, 604800) // 7 days
        modelUrl = data?.signedUrl || (job as any).output_model_path
      }

      const thumbPath = toRelativePath((job as any).thumbnail_path, 'generated-models')
      if (thumbPath) {
        const { data } = await supabaseAdmin.storage
          .from('generated-models')
          .createSignedUrl(thumbPath, 604800) // 7 days
        thumbnailUrl = data?.signedUrl || (job as any).thumbnail_path
      }
    }

    return NextResponse.json({
      success: true,
      status: (job as any).status,
      progress: (job as any).progress,
      quality: (job as any).quality,
      modelUrl,
      thumbnailUrl,
      stats: (job as any).model_stats,
      error: (job as any).error_message,
      createdAt: (job as any).created_at,
      completedAt: (job as any).completed_at,
    })
  } catch (error) {
    console.error('[job-status API] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
