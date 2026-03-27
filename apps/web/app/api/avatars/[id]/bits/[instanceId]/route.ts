/**
 * DELETE /api/avatars/[id]/bits/[instanceId]
 *
 * Remove a placed bit instance from an avatar.
 * Returns 204 on success.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; instanceId: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId(request)
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id, instanceId } = await params
    const supabase = getSupabaseAdmin()

    const { data: avatar, error: fetchError } = await supabase
      .from('avatars')
      .select('*')
      .eq('id', id)
      .single()

    if (fetchError || !avatar) return NextResponse.json({ error: 'Avatar not found' }, { status: 404 })
    if ((avatar as any).user_id !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const currentData = (avatar as any).data ?? { bits: [] }
    const updatedBits = (currentData.bits ?? []).filter((b: any) => b.id !== instanceId)

    if (updatedBits.length === (currentData.bits ?? []).length) {
      return NextResponse.json({ error: 'Bit instance not found' }, { status: 404 })
    }

    const { error: updateError } = await (supabase as any)
      .from('avatars')
      .update({ data: { ...currentData, bits: updatedBits }, updated_at: new Date().toISOString() })
      .eq('id', id)

    if (updateError) {
      console.error('[bits/[instanceId] DELETE] DB error:', updateError)
      return NextResponse.json({ error: 'Failed to remove bit' }, { status: 500 })
    }

    return new NextResponse(null, { status: 204 })
  } catch (err) {
    console.error('[bits/[instanceId] DELETE] Error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
