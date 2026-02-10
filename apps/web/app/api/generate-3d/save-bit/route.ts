/**
 * API Route: Save Generated Bit to Library
 * 
 * POST /api/generate-3d/save-bit — Takes a completed generation job
 * and creates a new entry in the user's bit library.
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' },
        { status: 401 }
      )
    }

    const body = await request.json()
    const { jobId } = body
    const name = typeof body.name === 'string'
      ? body.name.trim().slice(0, 100).replace(/[<>"'&]/g, '')
      : 'My Custom Bit'

    if (!jobId || !name) {
      return NextResponse.json(
        { success: false, error: 'Job ID and name are required' },
        { status: 400 }
      )
    }

    const supabaseAdmin = getSupabaseAdmin()

    // Get the completed job
    const { data: job, error: jobError } = await supabaseAdmin
      .from('image_to_3d_jobs' as any)
      .select('*')
      .eq('id', jobId)
      .eq('user_id', userId)
      .eq('status', 'completed')
      .single()

    if (jobError || !job) {
      return NextResponse.json(
        { success: false, error: 'Completed job not found' },
        { status: 404 }
      )
    }

    if (!(job as any).output_model_path) {
      return NextResponse.json(
        { success: false, error: 'Job has no output model' },
        { status: 400 }
      )
    }

    // Store paths with bucket prefix so user-bits API can resolve them
    // output_model_path is a relative path within the generated-models bucket
    const modelPath = `generated-models:${(job as any).output_model_path}`
    const thumbnailPath = (job as any).thumbnail_path
      ? `generated-models:${(job as any).thumbnail_path}`
      : null

    // Create bit entry
    const { data: bit, error: bitError } = await (supabaseAdmin as any)
      .from('bits')
      .insert({
        user_id: userId,
        name,
        description: `Generated from image using Image-to-3D`,
        model_path: modelPath,
        thumbnail_path: thumbnailPath,
        category: 'details',
        tags: ['generated', 'image-to-3d'],
        preferred_joint_types: [],
        bounding_box: null,
        vertex_count: (job as any).model_stats?.vertices || null,
        default_material: 'plastic',
        is_public: false,
        is_approved: true,
        source: 'generated',
        generation_job_id: jobId,
      })
      .select('id')
      .single()

    if (bitError) {
      console.error('[save-bit API] DB error:', bitError)
      
      // Handle duplicate name error
      if ((bitError as any).code === '23505') {
        return NextResponse.json(
          { success: false, error: `A bit named "${name}" already exists in your library. Please choose a different name.` },
          { status: 409 }
        )
      }
      
      return NextResponse.json(
        { success: false, error: 'Failed to save bit' },
        { status: 500 }
      )
    }

    // Update job with model name
    await (supabaseAdmin as any)
      .from('image_to_3d_jobs')
      .update({ model_name: name })
      .eq('id', jobId)

    return NextResponse.json({
      success: true,
      bitId: bit.id,
    })
  } catch (error) {
    console.error('[save-bit API] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
