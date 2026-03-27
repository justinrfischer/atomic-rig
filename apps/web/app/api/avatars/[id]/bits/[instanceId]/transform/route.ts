/**
 * PUT /api/avatars/[id]/bits/[instanceId]/transform
 *
 * Update position, rotation, and/or scale of a placed bit instance.
 * Body: { position?: [x,y,z], rotation?: [x,y,z], scale?: [x,y,z] }
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'
import { normalizeVec3 } from '@/lib/transformNormalize'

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
    const { position, rotation, scale } = body

    const currentData = (avatar as any).data ?? { bits: [] }
    const bits: any[] = currentData.bits ?? []
    const idx = bits.findIndex((b: any) => b.id === instanceId)

    if (idx === -1) return NextResponse.json({ error: 'Bit instance not found' }, { status: 404 })

    const existing = bits[idx]
    const updatedTransform = {
      ...existing.transform,
      ...(position !== undefined && { position: normalizeVec3(position, [0, 0, 0]) }),
      ...(rotation !== undefined && { rotation: normalizeVec3(rotation, [0, 0, 0]) }),
      ...(scale   !== undefined && { scale:    normalizeVec3(scale,    [1, 1, 1]) }),
    }
    bits[idx] = { ...existing, transform: updatedTransform, isDirty: true }

    const { error: updateError } = await (supabase as any)
      .from('avatars')
      .update({ data: { ...currentData, bits }, updated_at: new Date().toISOString() })
      .eq('id', id)

    if (updateError) {
      console.error('[bits/transform PUT] DB error:', updateError)
      return NextResponse.json({ error: 'Failed to update transform' }, { status: 500 })
    }

    return NextResponse.json({ instance: bits[idx] })
  } catch (err) {
    console.error('[bits/transform PUT] Error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
