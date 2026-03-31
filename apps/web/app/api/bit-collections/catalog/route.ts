/**
 * Public API: Starter Bit Collections Catalog
 *
 * GET /api/bit-collections/catalog
 *   Returns all bit collections marked as is_starter=true, ordered by
 *   display_order then created_at. No auth required — these are public
 *   starter templates used during onboarding seeding.
 */

import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function GET() {
  const supabase = getSupabaseAdmin()

  const { data, error } = await (supabase as any)
    .from('bit_collections')
    .select(
      `id, name, description, tags, thumbnail_url, root_bone,
       bit_count, data, display_order, created_at`
    )
    .eq('is_starter', true)
    .eq('is_approved', true)
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[bit-collections/catalog] DB error:', error)
    return NextResponse.json({ error: 'Failed to fetch starter collections' }, { status: 500 })
  }

  return NextResponse.json({ collections: data ?? [] })
}
