/**
 * PUT /api/avatars/[id]/bits/[instanceId]/bone
 *
 * Change the skeleton bone attachment for a placed bit instance.
 * Body: { boneName: string }
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'

export async function PUT(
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

    const body = await request.json()
    const { boneName } = body

    if (!boneName || typeof boneName !== 'string') {
      return NextResponse.json({ error: 'boneName is required' }, { status: 400 })
    }

    const currentData = (avatar as any).data ?? { bits: [] }
    const bits: any[] = currentData.bits ?? []
    const idx = bits.findIndex((b: any) => b.id === instanceId)

    if (idx === -1) return NextResponse.json({ error: 'Bit instance not found' }, { status: 404 })

    bits[idx] = { ...bits[idx], jointId: boneName, isDirty: true }

    const { error: updateError } = await (supabase as any)
      .from('avatars')
      .update({ data: { ...currentData, bits }, updated_at: new Date().toISOString() })
      .eq('id', id)

    if (updateError) {
      console.error('[bits/bone PUT] DB error:', updateError)
      return NextResponse.json({ error: 'Failed to update bone attachment' }, { status: 500 })
    }

    return NextResponse.json({ instance: bits[idx] })
  } catch (err) {
    console.error('[bits/bone PUT] Error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
