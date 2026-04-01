import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const category = searchParams.get('category')
    const tagsParam = searchParams.get('tags')
    const filterTags = tagsParam ? tagsParam.split(',').map((t) => t.trim()).filter(Boolean) : []

    // ── DB starter bits — only what the admin has explicitly selected ────────
    const supabase = getSupabaseAdmin()
    let query = (supabase as any)
      .from('bits')
      .select(
        `id, name, description, category, tags, thumbnail_path, model_path,
         is_starter, display_order, vertex_count, upload_date`
      )
      .eq('is_starter', true)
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
      console.error('[bits/catalog] DB error:', error)
      return NextResponse.json({ error: 'Failed to fetch catalog' }, { status: 500 })
    }

    return NextResponse.json({ bits: dbBits ?? [] })
  } catch (error) {
    console.error('[bits/catalog] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
