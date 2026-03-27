/**
 * POST /api/avatars/[id]/bits/[instanceId]/duplicate
 *
 * Clone a placed bit instance with a new instanceId.
 * Body (optional): { transform?: { position?, rotation?, scale? } }
 * Returns: { instanceId: string } of the new copy.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'

export async function POST(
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
    const bits: any[] = currentData.bits ?? []
    const source = bits.find((b: any) => b.id === instanceId)

    if (!source) return NextResponse.json({ error: 'Bit instance not found' }, { status: 404 })

    const body = await request.json().catch(() => ({}))
    const { transform } = body

    const newInstanceId = crypto.randomUUID()
    const clone = {
      ...source,
      id: newInstanceId,
      isDirty: true,
      transform: transform
        ? { ...source.transform, ...transform }
        : { ...source.transform },
    }

    const { error: updateError } = await (supabase as any)
      .from('avatars')
      .update({
        data: { ...currentData, bits: [...bits, clone] },
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)

    if (updateError) {
      console.error('[bits/duplicate POST] DB error:', updateError)
      return NextResponse.json({ error: 'Failed to duplicate bit' }, { status: 500 })
    }

    return NextResponse.json({ instanceId: newInstanceId }, { status: 201 })
  } catch (err) {
    console.error('[bits/duplicate POST] Error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
