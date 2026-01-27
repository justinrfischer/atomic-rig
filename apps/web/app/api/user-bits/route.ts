/**
 * API Route: Get User Bits
 * 
 * Returns custom bits uploaded by the authenticated user.
 * GET /api/user-bits
 */

import { auth } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function GET() {
  try {
    // Get authenticated user
    const { userId } = await auth()
    
    console.log('[user-bits API] userId from Clerk:', userId)
    
    if (!userId) {
      // If not authenticated, return empty array (not an error)
      return NextResponse.json({ bits: [] })
    }
    
    // Get admin client
    const supabaseAdmin = getSupabaseAdmin()
    
    // Query user's bits
    const { data, error } = await (supabaseAdmin as any)
      .from('bits')
      .select('*')
      .eq('user_id', userId)
      .eq('is_approved', true)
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
    
    // Transform to BitDefinition format with signed URLs
    const bits = await Promise.all((data || []).map(async (row: any) => {
      // Generate signed URLs for private storage (valid for 1 hour)
      const { data: modelUrl } = await supabaseAdmin.storage
        .from('user-uploads')
        .createSignedUrl(row.model_path.split('/user-uploads/')[1], 3600)
      
      let thumbnailUrl = null
      if (row.thumbnail_path) {
        const { data: thumbUrl } = await supabaseAdmin.storage
          .from('thumbnails')
          .createSignedUrl(row.thumbnail_path.split('/thumbnails/')[1], 3600)
        thumbnailUrl = thumbUrl?.signedUrl || null
      }
      
      return {
        id: row.id,
        name: row.name,
        modelPath: modelUrl?.signedUrl || row.model_path,
        category: row.category || 'details',
        attachmentType: 'any',
        description: row.description || '',
        thumbnailPath: thumbnailUrl,
        tags: row.tags || [],
        preferredJointTypes: row.preferred_joint_types || [],
        isCustom: true,
        boundingBox: row.bounding_box,
        vertexCount: row.vertex_count
      }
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
