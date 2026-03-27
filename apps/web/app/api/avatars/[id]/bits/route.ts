/**
 * GET|POST /api/avatars/[id]/bits
 *
 * List and add bit instances on an avatar.
 * Auth: getAuthenticatedUserId — must own the avatar.
 *
 * The avatar's placed bits are stored in the avatar's `data` JSON column.
 * BitInstance shape (subset exposed via API):
 *   id          — unique instance ID
 *   bitId       — reference to bit catalog / user-uploaded bit
 *   jointId     — bone name this bit is attached to
 *   transform   — { position, rotation, scale } each [x, y, z]
 *   material    — material channel overrides
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'
import { getBit } from '@/lib/bitCatalog'
import { defaultChannels } from '@/lib/materialTypes'
import { normalizeTransform } from '@/lib/transformNormalize'

// ── shared helper ────────────────────────────────────────────────────────────

async function fetchAvatarOwned(id: string, userId: string) {
  const supabase = getSupabaseAdmin()
  const { data: avatar, error } = await supabase
    .from('avatars')
    .select('*')
    .eq('id', id)
    .single()

  if (error || !avatar) return { avatar: null, error: 'not_found' as const }
  if ((avatar as any).user_id !== userId) return { avatar: null, error: 'forbidden' as const }
  return { avatar: avatar as any, error: null }
}

// ── GET /api/avatars/[id]/bits ───────────────────────────────────────────────

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId(request)
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id } = await params
    const { avatar, error } = await fetchAvatarOwned(id, userId)

    if (error === 'not_found') return NextResponse.json({ error: 'Avatar not found' }, { status: 404 })
    if (error === 'forbidden') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const bits: unknown[] = avatar.data?.bits ?? []

    // Return a simplified view of each instance
    const instances = bits.map((b: any) => ({
      instanceId: b.id,
      bitId: b.bitId,
      name: b.name ?? null,
      boneAttachment: b.jointId ?? null,
      transform: b.transform ?? null,
      materialSlotId: b.material?.materialId ?? null,
      materialOverrides: b.material ?? null,
    }))

    return NextResponse.json({ bits: instances })
  } catch (err) {
    console.error('[avatars/[id]/bits GET] Error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ── POST /api/avatars/[id]/bits ──────────────────────────────────────────────

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId(request)
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id } = await params
    const { avatar, error } = await fetchAvatarOwned(id, userId)

    if (error === 'not_found') return NextResponse.json({ error: 'Avatar not found' }, { status: 404 })
    if (error === 'forbidden') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const body = await request.json()
    const { bitId, boneAttachment, transform, materialSlotId } = body

    if (!bitId) {
      return NextResponse.json({ error: 'bitId is required' }, { status: 400 })
    }

    const instanceId = crypto.randomUUID()
    // Use the bit definition's defaultMaterial if available, else plain defaults
    const bitDef = getBit(bitId)
    const defaultMat = bitDef?.defaultMaterial ?? defaultChannels(null)
    const newInstance = {
      id: instanceId,
      bitId,
      jointId: boneAttachment ?? 'Hips',
      transform: normalizeTransform(transform),

      material: defaultMat,
      isDirty: true,
    }

    const currentData = avatar.data ?? { bits: [] }
    const updatedBits = [...(currentData.bits ?? []), newInstance]
    const updatedData = { ...currentData, bits: updatedBits }

    const supabase = getSupabaseAdmin()
    const { error: updateError } = await (supabase as any)
      .from('avatars')
      .update({ data: updatedData, updated_at: new Date().toISOString() })
      .eq('id', id)

    if (updateError) {
      console.error('[avatars/[id]/bits POST] DB error:', updateError)
      return NextResponse.json({ error: 'Failed to add bit' }, { status: 500 })
    }

    return NextResponse.json({ instanceId }, { status: 201 })
  } catch (err) {
    console.error('[avatars/[id]/bits POST] Error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
