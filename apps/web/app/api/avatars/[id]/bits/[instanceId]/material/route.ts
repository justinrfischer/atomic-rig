/**
 * PUT /api/avatars/[id]/bits/[instanceId]/material
 *   Body: { materialSlotId: string }
 *   Switch which named material slot the instance uses.
 *
 * PATCH /api/avatars/[id]/bits/[instanceId]/material
 *   Body (partial): { color?, roughness?, metalness?, opacity?, emissive?, emissiveIntensity? }
 *   Fine-grained PBR tweaks — merges into existing material overrides.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'
import { type MaterialChannels, defaultChannels } from '@/lib/materialTypes'

/** Convert a #rrggbb hex string to a normalised [r, g, b] triple (0..1). */
function hexToRGB(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
  ]
}

/** Coerce an unknown stored value to a MaterialChannels base to merge into. */
function toChannels(raw: unknown): MaterialChannels {
  if (raw && typeof raw === 'object' && 'albedo' in raw) return raw as MaterialChannels
  return defaultChannels(null)
}

async function getAvatarInstance(id: string, instanceId: string, userId: string) {
  const supabase = getSupabaseAdmin()
  const { data: avatar, error } = await supabase
    .from('avatars')
    .select('*')
    .eq('id', id)
    .single()

  if (error || !avatar) return { avatar: null, bits: null, idx: -1, error: 'not_found' as const }
  if ((avatar as any).user_id !== userId) return { avatar: null, bits: null, idx: -1, error: 'forbidden' as const }

  const currentData = (avatar as any).data ?? { bits: [] }
  const bits: any[] = currentData.bits ?? []
  const idx = bits.findIndex((b: any) => b.id === instanceId)

  return { avatar: avatar as any, data: currentData, bits, idx, error: null }
}

// PUT — switch material slot
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; instanceId: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId(request)
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id, instanceId } = await params
    const res = await getAvatarInstance(id, instanceId, userId)

    if (res.error === 'not_found') return NextResponse.json({ error: 'Avatar not found' }, { status: 404 })
    if (res.error === 'forbidden') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    if (res.idx === -1) return NextResponse.json({ error: 'Bit instance not found' }, { status: 404 })

    const body = await request.json()
    const { materialSlotId } = body

    if (!materialSlotId) return NextResponse.json({ error: 'materialSlotId is required' }, { status: 400 })

    const { bits, data } = res as any
    bits[res.idx] = {
      ...bits[res.idx],
      material: { ...(bits[res.idx].material ?? {}), materialId: materialSlotId },
    }

    const supabase = getSupabaseAdmin()
    const { error: updateError } = await (supabase as any)
      .from('avatars')
      .update({ data: { ...data, bits }, updated_at: new Date().toISOString() })
      .eq('id', id)

    if (updateError) {
      console.error('[bits/material PUT] DB error:', updateError)
      return NextResponse.json({ error: 'Failed to update material' }, { status: 500 })
    }

    return NextResponse.json({ instance: bits[res.idx] })
  } catch (err) {
    console.error('[bits/material PUT] Error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PATCH — merge PBR property overrides
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; instanceId: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId(request)
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { id, instanceId } = await params
    const res = await getAvatarInstance(id, instanceId, userId)

    if (res.error === 'not_found') return NextResponse.json({ error: 'Avatar not found' }, { status: 404 })
    if (res.error === 'forbidden') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    if (res.idx === -1) return NextResponse.json({ error: 'Bit instance not found' }, { status: 404 })

    const body = await request.json()

    const { bits, data } = res as any
    const existing = bits[res.idx]

    // Build a proper MaterialChannels object by merging overrides in
    const ch: MaterialChannels = toChannels(existing.material)

    if (body.color !== undefined)             ch.albedo    = { color: hexToRGB(body.color) }
    if (body.roughness !== undefined)         ch.roughness = { value: body.roughness }
    if (body.metalness !== undefined)         ch.metalness = { value: body.metalness }
    if (body.emissive !== undefined)          ch.emission  = { ...ch.emission, color: hexToRGB(body.emissive) }
    if (body.emissiveIntensity !== undefined) ch.emission  = { ...ch.emission, intensity: body.emissiveIntensity }
    if (body.opacity !== undefined)           ch.transmission = { value: 1 - body.opacity, ior: 1.5, thickness: 0 }
    ch.presetId = null

    bits[res.idx] = { ...existing, material: ch }

    const supabase = getSupabaseAdmin()
    const { error: updateError } = await (supabase as any)
      .from('avatars')
      .update({ data: { ...data, bits }, updated_at: new Date().toISOString() })
      .eq('id', id)

    if (updateError) {
      console.error('[bits/material PATCH] DB error:', updateError)
      return NextResponse.json({ error: 'Failed to update material properties' }, { status: 500 })
    }

    return NextResponse.json({ instance: bits[res.idx] })
  } catch (err) {
    console.error('[bits/material PATCH] Error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
