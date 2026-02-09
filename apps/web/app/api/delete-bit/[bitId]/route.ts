/**
 * API Route: Delete Custom Bit
 * 
 * Deletes a custom bit from the user's library.
 * DELETE /api/delete-bit/[bitId]
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ bitId: string }> }
) {
  try {
    // Get authenticated user
    const { userId } = await auth()
    
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' },
        { status: 401 }
      )
    }
    
    const { bitId } = await params
    
    if (!bitId) {
      return NextResponse.json(
        { success: false, error: 'Bit ID is required' },
        { status: 400 }
      )
    }
    
    // Get admin client
    const supabaseAdmin = getSupabaseAdmin()
    
    // First, get the bit to verify ownership and get file paths
    const { data: bit, error: fetchError } = await supabaseAdmin
      .from('bits')
      .select('*')
      .eq('id', bitId)
      .eq('user_id', userId)
      .single()
    
    if (fetchError || !bit) {
      return NextResponse.json(
        { success: false, error: 'Bit not found or access denied' },
        { status: 404 }
      )
    }
    // Supabase client typing can make `data` a narrow type; treat as any here
    // so we can safely inspect storage paths. TODO: replace with proper `Bit` type.
    const bitAny = bit as any
    
    // Delete files from storage
    const deletePromises = []
    
    // Delete model file
    if (bitAny.model_path) {
      const modelPath = bitAny.model_path.split('/user-uploads/')[1]
      if (modelPath) {
        deletePromises.push(
          supabaseAdmin.storage.from('user-uploads').remove([modelPath])
        )
      }
    }
    
    // Delete thumbnail
    if (bitAny.thumbnail_path) {
      const thumbnailPath = bitAny.thumbnail_path.split('/thumbnails/')[1]
      if (thumbnailPath) {
        deletePromises.push(
          supabaseAdmin.storage.from('thumbnails').remove([thumbnailPath])
        )
      }
    }
    
    // Execute storage deletions
    await Promise.all(deletePromises)
    
    // Delete database record
    const { error: deleteError } = await supabaseAdmin
      .from('bits')
      .delete()
      .eq('id', bitId)
      .eq('user_id', userId)
    
    if (deleteError) {
      console.error('Error deleting bit from database:', deleteError)
      return NextResponse.json(
        { success: false, error: 'Failed to delete bit' },
        { status: 500 }
      )
    }
    
    return NextResponse.json({ success: true })
    
  } catch (error) {
    console.error('Delete bit API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
