/**
 * API Route: Upload Custom Bit
 * 
 * Handles file upload from client, validates, and stores in Supabase.
 * POST /api/upload-bit
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { validateFile, uploadToSupabase, type BitMetadata } from '@/lib/bitUpload'
import { supabase } from '@/lib/supabase'

export async function POST(request: NextRequest) {
  try {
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
    const name = formData.get('name') as string
    const description = formData.get('description') as string | null
    const category = formData.get('category') as string
    const tagsString = formData.get('tags') as string | null
    const preferredJointTypesString = formData.get('preferredJointTypes') as string | null
    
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
    const { data: existingBit } = await supabase
      .from('bits')
      .select('id')
      .eq('user_id', userId)
      .eq('name', name)
      .single()
    
    if (existingBit) {
      finalName = `${name}_${Date.now()}`
      console.log(`Duplicate name detected. Renaming to: ${finalName}`)
    }
    
    // 7. Prepare metadata
    const metadata: BitMetadata = {
      name: finalName,
      description: description || undefined,
      category,
      tags,
      preferredJointTypes
    }
    
    // 8. Upload to Supabase
    const result = await uploadToSupabase(file, metadata, userId)
    
    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: 500 }
      )
    }
    
    // 9. Return success response
    return NextResponse.json({
      success: true,
      bitId: result.bitId,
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
