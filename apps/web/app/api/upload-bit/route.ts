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

// Configure route to handle large file uploads
export const runtime = 'nodejs'
export const maxDuration = 60 // Max 60 seconds

export async function POST(request: NextRequest) {
  try {
    // Get admin client (server-side only)
    const supabaseAdmin = getSupabaseAdmin()
    
    // 1. Authenticate user
    const { userId } = await auth()
    
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Authentication required' },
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
    const tagsString = formData.get('tags') as string | null
    const preferredJointTypesString = formData.get('preferredJointTypes') as string | null
    const boundingBoxString = formData.get('boundingBox') as string | null
    const vertexCountString = formData.get('vertexCount') as string | null
    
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
    
    // 5. Parse tags and preferred joint types
    const tags = tagsString
      ? tagsString.split(',').map(tag => tag.trim()).filter(tag => tag.length > 0)
      : []
    
    const preferredJointTypes = preferredJointTypesString
      ? preferredJointTypesString.split(',').map(type => type.trim()).filter(type => type.length > 0)
      : []
    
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
    const { data: modelData, error: modelError } = await supabaseAdmin.storage
      .from('user-uploads')
      .upload(modelFileName, file, {
        contentType: 'model/gltf-binary',
        upsert: false
      })
    
    if (modelError) {
      return NextResponse.json(
        { success: false, error: `Failed to upload model: ${modelError.message}` },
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
      // Cleanup: Delete uploaded files if database insert fails
      await supabaseAdmin.storage.from('user-uploads').remove([modelFileName])
      if (thumbnailData) {
        await supabaseAdmin.storage.from('thumbnails').remove([thumbnailFileName])
      }
      
      return NextResponse.json(
        { success: false, error: `Failed to save metadata: ${dbError.message}` },
        { status: 500 }
      )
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
