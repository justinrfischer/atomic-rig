/**
 * API Route: Generate 3D Model
 * 
 * POST /api/generate-3d — Starts a new image-to-3D generation job.
 * Validates credits, rate limits, uploads image, creates job, triggers Modal.com.
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { RATE_LIMITS, QUALITY_CREDIT_COSTS, type QualityPreset } from '@/lib/creditManager'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' },
        { status: 401 }
      )
    }

    const supabaseAdmin = getSupabaseAdmin()

    // Parse multipart form data
    const formData = await request.formData()
    const imageFile = formData.get('image') as File | null
    const quality = (formData.get('quality') as string) || 'fast'
    const detectionMode = 'auto-detect'

    if (!imageFile) {
      return NextResponse.json(
        { success: false, error: 'No image provided' },
        { status: 400 }
      )
    }

    // Validate image
    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg']
    if (!allowedTypes.includes(imageFile.type)) {
      return NextResponse.json(
        { success: false, error: 'Only PNG and JPG images are supported' },
        { status: 400 }
      )
    }

    const maxSize = 10 * 1024 * 1024 // 10MB
    if (imageFile.size > maxSize) {
      return NextResponse.json(
        { success: false, error: 'Image must be under 10MB' },
        { status: 400 }
      )
    }

    if (!['fast'].includes(quality)) {
      return NextResponse.json(
        { success: false, error: 'Invalid quality setting' },
        { status: 400 }
      )
    }

    // Clean up stale jobs: mark jobs stuck in pending/processing as failed
    // (pending > 10 min or processing > 30 min are considered dead)
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString()

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabaseAdmin
      .from('image_to_3d_jobs' as any) as any)
      .update({ status: 'failed', error_message: 'Job timed out' })
      .eq('user_id', userId)
      .eq('status', 'pending')
      .lt('created_at', tenMinAgo)

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabaseAdmin
      .from('image_to_3d_jobs' as any) as any)
      .update({ status: 'failed', error_message: 'Job timed out' })
      .eq('user_id', userId)
      .eq('status', 'processing')
      .lt('created_at', thirtyMinAgo)

    // Rate limit: check concurrent jobs (after stale cleanup)
    const { count: activeJobCount } = await supabaseAdmin
      .from('image_to_3d_jobs' as any)
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .in('status', ['pending', 'processing'])

    if ((activeJobCount || 0) >= RATE_LIMITS.MAX_CONCURRENT_JOBS) {
      return NextResponse.json(
        { success: false, error: `Maximum ${RATE_LIMITS.MAX_CONCURRENT_JOBS} concurrent jobs allowed. Please wait for a job to complete.` },
        { status: 429 }
      )
    }

    // Rate limit: check daily generations
    const today = new Date()
    today.setUTCHours(0, 0, 0, 0)

    const { count: dailyCount } = await supabaseAdmin
      .from('image_to_3d_jobs' as any)
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('created_at', today.toISOString())

    if ((dailyCount || 0) >= RATE_LIMITS.MAX_DAILY_GENERATIONS) {
      return NextResponse.json(
        { success: false, error: `Daily limit of ${RATE_LIMITS.MAX_DAILY_GENERATIONS} generations reached. Try again tomorrow.` },
        { status: 429 }
      )
    }

    // Atomic credit deduction — tiered by quality (fast=1, balanced=2, high=3)
    const creditCost = QUALITY_CREDIT_COSTS[quality as QualityPreset] ?? 2
    const { data: creditResult, error: creditError } = await supabaseAdmin
      .rpc('deduct_credit' as any, { p_user_id: userId, p_amount: creditCost } as any)

    if (creditError || !(creditResult as any)?.success) {
      return NextResponse.json(
        { success: false, error: 'Insufficient credits. Purchase a credit pack to continue.' },
        { status: 402 }
      )
    }

    // Upload image to Supabase Storage
    const imageBuffer = await imageFile.arrayBuffer()
    const imagePath = `generation-inputs/${userId}/${Date.now()}-${imageFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`

    const { error: uploadError } = await supabaseAdmin.storage
      .from('generated-models')
      .upload(imagePath, imageBuffer, {
        contentType: imageFile.type,
        upsert: false,
      })

    if (uploadError) {
      // Refund the credit since upload failed
      try {
        await supabaseAdmin.rpc('refund_credit' as any, { p_user_id: userId, p_amount: creditCost } as any)
      } catch (refundErr) {
        console.error('[generate-3d API] CRITICAL: Credit refund failed after upload error:', refundErr)
      }
      console.error('[generate-3d API] Upload error:', uploadError)
      return NextResponse.json(
        { success: false, error: 'Failed to upload image' },
        { status: 500 }
      )
    }

    // Get signed image URL for Modal service (bucket is private)
    const { data: signedUrlData, error: signedUrlError } = await supabaseAdmin.storage
      .from('generated-models')
      .createSignedUrl(imagePath, 3600) // 1 hour expiry

    if (signedUrlError || !signedUrlData?.signedUrl) {
      try {
        await supabaseAdmin.rpc('refund_credit' as any, { p_user_id: userId, p_amount: creditCost } as any)
      } catch (refundErr) {
        console.error('[generate-3d API] CRITICAL: Credit refund failed after signed URL error:', refundErr)
      }
      console.error('[generate-3d API] Signed URL error:', signedUrlError)
      return NextResponse.json(
        { success: false, error: 'Failed to prepare image for processing' },
        { status: 500 }
      )
    }

    // Create job record
    const { data: job, error: jobError } = await supabaseAdmin
      .from('image_to_3d_jobs' as any)
      .insert({
        user_id: userId,
        image_path: imagePath,
        status: 'pending',
        quality,
        progress: 0,
      } as any)
      .select('id')
      .single()

    if (jobError) {
      // Refund credit since job creation failed
      try {
        await supabaseAdmin.rpc('refund_credit' as any, { p_user_id: userId, p_amount: creditCost } as any)
      } catch (refundErr) {
        console.error('[generate-3d API] CRITICAL: Credit refund failed after job creation error:', refundErr)
      }
      console.error('[generate-3d API] Job creation error:', jobError)
      return NextResponse.json(
        { success: false, error: 'Failed to create generation job' },
        { status: 500 }
      )
    }

    // Trigger Modal.com function (async, fire-and-forget)
    // In production, this calls the Modal.com webhook endpoint
    // For development, jobs stay in 'pending' until Modal picks them up
    const modalEndpoint = process.env.MODAL_WEBHOOK_URL
    if (modalEndpoint) {
      try {
        const modalResponse = await fetch(modalEndpoint, {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.MODAL_API_TOKEN || ''}`,
          },
          body: JSON.stringify({
            jobId: (job as any).id,
            imageUrl: signedUrlData.signedUrl,
            quality,
            detectionMode: detectionMode,
            userId,
          }),
        })
        const modalBody = await modalResponse.text()
        console.log(`[generate-3d API] Modal response: ${modalResponse.status} ${modalBody}`)
        if (!modalResponse.ok) {
          console.error(`[generate-3d API] Modal trigger returned ${modalResponse.status}: ${modalBody}`)
        }
      } catch (modalError) {
        // Non-fatal: Modal may pick up pending jobs via polling instead
        console.warn('[generate-3d API] Modal trigger failed (non-fatal):', modalError)
      }
    } else {
      console.log('[generate-3d API] MODAL_WEBHOOK_URL not configured — job will remain pending')
    }

    console.log(`[generate-3d API] Job ${(job as any).id} created for user ${userId} (quality: ${quality})`)

    return NextResponse.json({
      success: true,
      jobId: (job as any).id,
      status: 'pending',
      creditsRemaining: (creditResult as any).remaining,
    })
  } catch (error) {
    console.error('[generate-3d API] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Generation failed' },
      { status: 500 }
    )
  }
}
