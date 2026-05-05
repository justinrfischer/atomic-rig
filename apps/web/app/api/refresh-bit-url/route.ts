/**
 * API Route: Refresh Signed URL for a User Bit
 *
 * Re-generates a fresh 7-day signed model URL for a bit owned by the caller.
 * GET /api/refresh-bit-url?bitId=<uuid>
 */

import { auth } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { resolveStoragePath } from '@/lib/storageUtils'

export async function GET(request: Request) {
  const { userId } = await auth()
  if (!userId) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const bitId = searchParams.get('bitId')
  if (!bitId) {
    return NextResponse.json({ error: 'bitId is required' }, { status: 400 })
  }

  const supabaseAdmin = getSupabaseAdmin()

  // Fetch bit — enforce ownership via user_id
  const { data: row, error } = await (supabaseAdmin as any)
    .from('bits')
    .select('model_path')
    .eq('id', bitId)
    .eq('user_id', userId)
    .single()

  if (error || !row?.model_path) {
    return NextResponse.json({ error: 'Bit not found' }, { status: 404 })
  }

  const { bucket, path } = resolveStoragePath(row.model_path, 'user-uploads')
  const { data: signed, error: signError } = await supabaseAdmin.storage
    .from(bucket)
    .createSignedUrl(path, 604800) // 7 days

  if (signError || !signed?.signedUrl) {
    return NextResponse.json({ error: 'Failed to generate signed URL' }, { status: 500 })
  }

  return NextResponse.json({ modelPath: signed.signedUrl })
}
