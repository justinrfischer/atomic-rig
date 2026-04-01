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
       bit_count, data, display_order, created_at, updated_at`
    )
    .eq('is_starter', true)
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[bit-collections/catalog] DB error:', error)
    return NextResponse.json({ error: 'Failed to fetch starter collections' }, { status: 500 })
  }

  // Map to BitCollectionSummary shape (same as /api/bit-collections)
  const collections = (data ?? []).map((row: any) => ({
    id: row.id,
    collectionId: row.data?.collectionId || row.id,
    name: row.name,
    description: row.description || '',
    rootBone: row.root_bone || '',
    bitCount: row.bit_count || 0,
    tags: row.tags ?? [],
    thumbnail: row.thumbnail_url || row.data?.thumbnail || null,
    bitThumbnails: [],
    createdDate: row.created_at,
    lastModified: row.updated_at || row.created_at,
  }))

  return NextResponse.json({ collections })
}
