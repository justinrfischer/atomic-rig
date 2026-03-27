import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { BitCatalog } from '@/lib/bitCatalog'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const category = searchParams.get('category')
    const tagsParam = searchParams.get('tags')
    const filterTags = tagsParam ? tagsParam.split(',').map((t) => t.trim()).filter(Boolean) : []

    // ── Static catalog bits (always available, no DB required) ──────────────
    let staticBits = Object.values(BitCatalog).map((b) => ({
      id: b.id,
      name: b.name,
      description: b.description,
      category: b.category,
      tags: b.tags ?? [],
      thumbnail_path: b.thumbnailPath ?? null,
      model_path: b.modelPath,
      is_starter: true,
      display_order: 0,
      source: 'static' as const,
    }))

    if (category) {
      staticBits = staticBits.filter((b) => b.category === category)
    }
    if (filterTags.length > 0) {
      staticBits = staticBits.filter((b) =>
        filterTags.some((t) => (b.tags as string[]).includes(t))
      )
    }

    // ── DB starter bits (approved bits uploaded by creators) ─────────────────
    const supabase = getSupabaseAdmin()
    let query = (supabase as any)
      .from('bits')
      .select(
        `id, name, description, category, tags, thumbnail_path,
         is_starter, display_order, vertex_count, upload_date, created_at`
      )
      .eq('is_starter', true)
      .eq('is_approved', true)
      .order('display_order', { ascending: true })
      .order('upload_date', { ascending: false })

    if (category) {
      query = query.eq('category', category)
    }
    if (filterTags.length > 0) {
      query = query.overlaps('tags', filterTags)
    }

    const { data: dbBits, error } = await query

    if (error) {
      console.error('[bits/catalog] DB error (returning static only):', error)
      return NextResponse.json({ bits: staticBits })
    }

    // Merge: DB bits override static bits with the same id
    const dbIds = new Set((dbBits ?? []).map((b: any) => b.id))
    const merged = [...staticBits.filter((b) => !dbIds.has(b.id)), ...(dbBits ?? [])]

    return NextResponse.json({ bits: merged })
  } catch (error) {
    console.error('[bits/catalog] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
