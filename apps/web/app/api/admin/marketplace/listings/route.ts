/**
 * API Route: Admin — List Marketplace Listings
 *
 * GET /api/admin/marketplace/listings?status=pending
 *   — Admin only (publicMetadata.role === 'admin')
 *   — Returns listings filtered by status (default: pending).
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import { requireAdminAuth } from '@/lib/adminAuth'

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAdminAuth()
    if (authResult instanceof NextResponse) return authResult

    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status') || 'pending'
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 100)

    const supabase = getSupabaseAdmin()

    const { data, error } = await supabase
      .from('marketplace_items')
      .select(`
        id, item_type, creator_id, title, description,
        price_usd, preview_images, tags, source,
        platform_stats, compatible_platforms,
        status, created_at, updated_at
      `)
      .eq('status', status)
      .order('created_at', { ascending: true })
      .limit(limit)

    if (error) {
      console.error('[admin/marketplace/listings GET] Error:', error)
      return NextResponse.json({ error: 'Failed to fetch listings' }, { status: 500 })
    }

    return NextResponse.json({ listings: data ?? [], total: data?.length ?? 0 })
  } catch (err) {
    console.error('[admin/marketplace/listings GET] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
