import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { uploadFile, validateFile, generateFilePath, BUCKETS } from '@/lib/storage'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// POST /api/upload - Upload file to Supabase Storage
export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth()
    
    if (!userId) {
      return NextResponse.json({ error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' }, { status: 401 })
    }

    const formData = await request.formData()
    const file = formData.get('file') as File
    const bucket = formData.get('bucket') as keyof typeof BUCKETS || 'USER_UPLOADS'
    const fileType = formData.get('type') as 'model' | 'image' || 'model'

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // Validate file
    try {
      validateFile(file, fileType)
    } catch (error) {
      return NextResponse.json({ 
        error: error instanceof Error ? error.message : 'Invalid file' 
      }, { status: 400 })
    }

    // Generate unique file path
    const filePath = generateFilePath(userId, file.name)

    // Upload to Supabase Storage
    const data = await uploadFile(bucket, filePath, file, {
      contentType: file.type,
      cacheControl: '31536000', // 1 year cache
      upsert: false
    })

    // Get public URL (for public buckets)
    const publicUrl = bucket === 'PUBLIC_BITS' || bucket === 'THUMBNAILS'
      ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKETS[bucket]}/${filePath}`
      : null

    return NextResponse.json({
      success: true,
      data: {
        path: data.path,
        fullPath: data.fullPath,
        publicUrl,
        bucket: BUCKETS[bucket],
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type
      }
    }, { status: 201 })

  } catch (error) {
    console.error('Upload error:', error)
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Upload failed'
    }, { status: 500 })
  }
}
