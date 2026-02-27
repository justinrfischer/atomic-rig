/**
 * API Route: Update Catalog Bit Thumbnails
 * 
 * Uploads generated thumbnails for built-in catalog bits to Supabase storage.
 * POST /api/update-catalog-thumbnails
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdmin } from '@/lib/supabase'

export const runtime = 'nodejs'
export const maxDuration = 60

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 })
    }

    const supabaseAdmin = getSupabaseAdmin()
    
    // Parse multipart form data
    const formData = await request.formData()
    const bitId = formData.get('bitId') as string
    const thumbnail = formData.get('thumbnail') as File
    
    if (!bitId || !thumbnail) {
      return NextResponse.json(
        { success: false, error: 'Missing bitId or thumbnail' },
        { status: 400 }
      )
    }
    
    // Upload thumbnail to catalog-thumbnails folder
    const thumbnailFileName = `catalog/${bitId}.png`
    
    const { data: uploadData, error: uploadError } = await supabaseAdmin.storage
      .from('thumbnails')
      .upload(thumbnailFileName, thumbnail, {
        contentType: 'image/png',
        upsert: true // Replace if exists
      })
    
    if (uploadError) {
      console.error('Thumbnail upload error:', uploadError)
      return NextResponse.json(
        { success: false, error: `Upload failed: ${uploadError.message}` },
        { status: 500 }
      )
    }
    
    // Get public URL
    const { data: urlData } = supabaseAdmin.storage
      .from('thumbnails')
      .getPublicUrl(thumbnailFileName)
    
    return NextResponse.json({
      success: true,
      thumbnailPath: urlData.publicUrl,
      storagePath: uploadData.path
    })
    
  } catch (error) {
    console.error('Update catalog thumbnails API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
