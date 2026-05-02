/**
 * API Route: Upload Custom Bit
 * 
 * Handles file upload from client, validates, and stores in Supabase.
 * POST /api/upload-bit
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { validateFile, type BitMetadata } from '@/lib/bitUpload'
import { getSupabaseAdmin } from '@/lib/supabase'
import { labelsToPreferredJointTypes } from '@/lib/constants/bitLabels'

// Configure route to handle large file uploads
export const runtime = 'nodejs'
export const maxDuration = 60 // Max 60 seconds

export async function POST(request: NextRequest) {
  try {
    // Ensure service role key is available on the server
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error('[upload-bit API] Missing SUPABASE_SERVICE_ROLE_KEY in environment')
      return NextResponse.json(
        { success: false, error: 'Server misconfiguration: database admin credentials not configured' },
        { status: 500 }
      )
    }

    // Get admin client (server-side only)
    const supabaseAdmin = getSupabaseAdmin()
    
    // Log incoming request metadata for diagnostics
    try {
      console.log('[upload-bit API] Request headers:', {
        contentLength: request.headers.get('content-length'),
        contentType: request.headers.get('content-type'),
        origin: request.headers.get('origin')
      })
    } catch (e) {
      console.warn('[upload-bit API] Failed to log request headers', e)
    }

    // 1. Authenticate user
    const { userId } = await auth()
    
    if (!userId) {
      console.warn('[upload-bit API] Authentication required (no userId)')
      return NextResponse.json(
        { success: false, error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' },
        { status: 401 }
      )
    }
    
    // 2. Parse FormData
    const formData = await request.formData()
    const file = formData.get('file') as File | null
    const thumbnail = formData.get('thumbnail') as File | null
    const name = formData.get('name') as string
    const description = formData.get('description') as string | null
    const category = formData.get('category') as string
    const labelsString = formData.get('labels') as string | null
    const boundingBoxString = formData.get('boundingBox') as string | null
    const vertexCountString = formData.get('vertexCount') as string | null

    console.log('[upload-bit API] Parsed form data:', {
      hasFile: !!file,
      fileName: file ? file.name : null,
      fileSize: file ? file.size : null,
      hasThumbnail: !!thumbnail,
      name,
      category,
      userId
    })
    
    // 3. Validate required fields
    if (!file) {
      return NextResponse.json(
        { success: false, error: 'No file provided' },
        { status: 400 }
      )
    }
    
    if (!name || !category) {
      return NextResponse.json(
        { success: false, error: 'Name and category are required' },
        { status: 400 }
      )
    }
    
    // 4. Validate file
    const validation = validateFile(file)
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.error },
        { status: 400 }
      )
    }
    
    // 5. Parse labels JSON and derive tags + preferred_joint_types
    let labels: Record<string, string[]> = {}
    if (labelsString) {
      try { labels = JSON.parse(labelsString) } catch { /* ignore malformed */ }
    }
    const preferredJointTypes = labelsToPreferredJointTypes(labels)
    const tags = Object.values(labels).flat()
    
    // 6. Check for duplicate name and auto-append timestamp if needed
    let finalName = name
    const { data: existingBit } = await supabaseAdmin
      .from('bits')
      .select('id')
      .eq('user_id', userId)
      .eq('name', name)
      .single()
    
    if (existingBit) {
      finalName = `${name}_${Date.now()}`
      console.log(`Duplicate name detected. Renaming to: ${finalName}`)
    }
    
    // 7. Parse analysis data
    const boundingBox = boundingBoxString ? JSON.parse(boundingBoxString) : null
    const vertexCount = vertexCountString ? parseInt(vertexCountString, 10) : null
    
    // 8. Generate filenames
    const timestamp = Date.now()
    const sanitizedFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const modelFileName = `${userId}/${timestamp}_${sanitizedFileName}`
    const thumbnailFileName = `${userId}/${timestamp}_${sanitizedFileName.replace('.glb', '.jpg')}`
    
    // 9. Upload model to Supabase Storage
    let modelData, modelError
    try {
      const res = await supabaseAdmin.storage
        .from('user-uploads')
        .upload(modelFileName, file as File, {
          contentType: 'model/gltf-binary',
          upsert: false
        })
      modelData = res.data
      modelError = res.error
      if (modelError) {
        console.error('[upload-bit API] Supabase model upload error:', modelError)
        // Continue to cleanup and return helpful error
        await supabaseAdmin.storage.from('user-uploads').remove([modelFileName]).catch(() => {})
        return NextResponse.json(
          { success: false, error: `Failed to upload model: ${modelError.message}` },
          { status: 500 }
        )
      }
    } catch (err) {
      console.error('[upload-bit API] Exception during model upload:', err)
      return NextResponse.json(
        { success: false, error: err instanceof Error ? err.message : String(err) },
        { status: 500 }
      )
    }
    
    // 10. Upload thumbnail to Supabase Storage (if provided)
    let thumbnailData = null
    if (thumbnail) {
      const { data, error: thumbnailError } = await supabaseAdmin.storage
        .from('thumbnails')
        .upload(thumbnailFileName, thumbnail, {
          contentType: 'image/jpeg',
          upsert: false
        })
      
      if (!thumbnailError) {
        thumbnailData = data
      }
    }
    
    // 11. Get public URLs
    const { data: modelUrlData } = supabaseAdmin.storage
      .from('user-uploads')
      .getPublicUrl(modelFileName)
    
    const { data: thumbnailUrlData } = thumbnailData
      ? supabaseAdmin.storage.from('thumbnails').getPublicUrl(thumbnailFileName)
      : { data: null }
    
    // 12. Insert metadata into bits table
    const { data: bitData, error: dbError } = await (supabaseAdmin as any)
      .from('bits')
      .insert({
        user_id: userId,
        name: finalName,
        description: description || null,
        model_path: modelUrlData.publicUrl,
        thumbnail_path: thumbnailUrlData?.publicUrl || null,
        category,
        tags,
        labels,
        preferred_joint_types: preferredJointTypes,
        bounding_box: boundingBox,
        vertex_count: vertexCount,
        default_material: 'plastic',
        is_public: false,
        is_approved: true
      })
      .select('id')
      .single()
    
    if (dbError) {
      console.error('[upload-bit API] Database insert error:', dbError)
      // Cleanup: Delete uploaded files if database insert fails
      await supabaseAdmin.storage.from('user-uploads').remove([modelFileName]).catch(() => {})
      if (thumbnailData) {
        await supabaseAdmin.storage.from('thumbnails').remove([thumbnailFileName]).catch(() => {})
      }
      
      return NextResponse.json(
        { success: false, error: `Failed to save metadata: ${dbError.message}` },
        { status: 500 }
      )
    }
    
    // Record new user-created label values in the registry (non-critical)
    const registryRows = Object.entries(labels).flatMap(([category, values]) =>
      values.map((value) => ({
        category,
        value,
        created_by: userId,
        is_predefined: false,
        is_approved: true,
        use_count: 1,
      }))
    )
    if (registryRows.length > 0) {
      await (supabaseAdmin as any)
        .from('bit_label_registry')
        .upsert(registryRows, { onConflict: 'category,value', ignoreDuplicates: true })
        .catch(() => {}) // non-critical — don't fail upload if registry write fails
    }

    // 13. Return success response
    return NextResponse.json({
      success: true,
      bitId: bitData.id,
      message: 'Bit uploaded successfully',
      finalName: finalName !== name ? finalName : undefined
    })
    
  } catch (error) {
    console.error('Upload API error:', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      },
      { status: 500 }
    )
  }
}
