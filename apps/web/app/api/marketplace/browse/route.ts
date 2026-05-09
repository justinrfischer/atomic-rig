/**
 * API Route: Marketplace Browse
 *
 * GET /api/marketplace/browse
 *   — Public endpoint for browsing active marketplace listings.
 *
 * Query parameters:
 *   page       (number, default 1)
 *   limit      (number, default 24, max 100)
 *   itemType   bit | collection | avatar
 *   platform   vrchat-pc | vrchat-quest | generic
 *   minPrice   number
 *   maxPrice   number
 *   tags       comma-separated tag list
 *   source     ai-generated | hand-crafted
 *   sort       newest | popular | price-asc | price-desc | rating (default: newest)
 *   q          free-text search query (uses Postgres full-text search)
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import type { BrowseResult, MarketplaceListingCard } from '@/lib/types/marketplace'

const DEFAULT_PAGE_SIZE = 24
const MAX_PAGE_SIZE = 100

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl

    const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1)
    const limit = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, parseInt(searchParams.get('limit') ?? String(DEFAULT_PAGE_SIZE), 10) || DEFAULT_PAGE_SIZE)
    )
    const offset = (page - 1) * limit

    const itemType = searchParams.get('itemType') ?? undefined
    const platform = searchParams.get('platform') ?? undefined
    const creatorId = searchParams.get('creatorId') ?? undefined
    const minPrice = searchParams.get('minPrice') ? Number(searchParams.get('minPrice')) : undefined
    const maxPrice = searchParams.get('maxPrice') ? Number(searchParams.get('maxPrice')) : undefined
    const rawTags = searchParams.get('tags')
    const tags = rawTags ? rawTags.split(',').map((t) => t.trim()).filter(Boolean) : undefined
    const source = searchParams.get('source') ?? undefined
    const sort = searchParams.get('sort') ?? 'newest'
    const q = searchParams.get('q')?.trim() ?? undefined

    const supabase = getSupabaseAdmin()

    // Base query — always filter to active listings
    // Note: creator_accounts join is done separately (no FK constraint in schema)
    let query = supabase
      .from('marketplace_items')
      .select(
        `
        id, item_type, creator_id, title, price_usd,
        preview_images, bit_id, bit_ids, avatar_id,
        tags, source, commercial_use,
        compatible_platforms, platform_stats,
        purchase_count, average_rating, review_count,
        created_at
        `,
        { count: 'exact' }
      )
      .eq('status', 'active')

    // --- Filters ---
    if (creatorId) {
      query = query.eq('creator_id', creatorId)
    }

    if (itemType && ['bit', 'collection', 'avatar'].includes(itemType)) {
      query = query.eq('item_type', itemType)
    }

    if (platform) {
      // Filter listings that have been validated for this platform
      query = query.contains('compatible_platforms', [platform])
    }

    if (minPrice !== undefined && !isNaN(minPrice)) {
      query = query.gte('price_usd', minPrice)
    }

    if (maxPrice !== undefined && !isNaN(maxPrice)) {
      query = query.lte('price_usd', maxPrice)
    }

    if (tags && tags.length > 0) {
      // listings that contain ALL of the requested tags
      query = query.contains('tags', tags)
    }

    if (source && ['ai-generated', 'hand-crafted'].includes(source)) {
      query = query.eq('source', source)
    }

    // Full-text search via generated search_vector column
    if (q) {
      query = query.textSearch('search_vector', q, { type: 'websearch', config: 'english' })
    }

    // --- Sorting ---
    switch (sort) {
      case 'popular':
        query = query.order('purchase_count', { ascending: false })
        break
      case 'price-asc':
        query = query.order('price_usd', { ascending: true })
        break
      case 'price-desc':
        query = query.order('price_usd', { ascending: false })
        break
      case 'rating':
        query = query
          .order('average_rating', { ascending: false, nullsFirst: false })
          .order('review_count', { ascending: false })
        break
      case 'newest':
      default:
        query = query.order('created_at', { ascending: false })
        break
    }

    // --- Pagination ---
    // Run the paginated query. If offset is beyond the last row, Supabase
    // returns PGRST103. We handle it by returning an empty result set.
    const { data, count, error } = await query.range(offset, offset + limit - 1)

    if (error) {
      // PGRST103 = "Requested range not satisfiable" (page is beyond last row)
      if (error.code === 'PGRST103') {
        // Run a count-only query to get the real total so callers can adjust
        const { count: realCount } = await supabase
          .from('marketplace_items')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'active')
        const emptyResult: BrowseResult = {
          listings: [],
          total: realCount ?? 0,
          page,
          limit,
          hasMore: false,
        }
        return NextResponse.json(emptyResult, {
          headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
        })
      }
      console.error('[marketplace/browse] Supabase error:', error)
      return NextResponse.json({ error: 'Failed to fetch listings' }, { status: 500 })
    }

    const total = count ?? 0

    // Fetch creator account info separately (no FK in schema — must use a manual join)
    const creatorIds = [...new Set((data ?? []).map((r: any) => r.creator_id as string))]
    const creatorMap: Record<string, { display_name?: string; is_verified?: boolean }> = {}
    if (creatorIds.length > 0) {
      const { data: creators } = await supabase
        .from('creator_accounts')
        .select('user_id, display_name, is_verified')
        .in('user_id', creatorIds)
      for (const c of creators ?? []) {
        creatorMap[c.user_id] = { display_name: c.display_name, is_verified: c.is_verified }
      }
    }

    // Thumbnail fallback — for listings with no preview_images, pull from source item
    const thumbnailMap: Record<string, string> = {}
    const noThumb = (data ?? []).filter((r: any) => !r.preview_images?.length)
    if (noThumb.length > 0) {
      const singleBitIds = [...new Set(noThumb.filter((r: any) => r.bit_id).map((r: any) => r.bit_id as string))]
      const collectionIds = [...new Set(noThumb.filter((r: any) => r.item_type === 'collection' && r.bit_ids?.length).map((r: any) => r.bit_ids[0] as string))]
      const avatarIds = [...new Set(noThumb.filter((r: any) => r.avatar_id).map((r: any) => r.avatar_id as string))]
      await Promise.all([
        singleBitIds.length > 0 && supabase.from('bits').select('id, thumbnail_url').in('id', singleBitIds)
          .then(({ data: bits }: { data: { id: string; thumbnail_url: string | null }[] | null }) => { for (const b of bits ?? []) { if (b.thumbnail_url) thumbnailMap[b.id] = b.thumbnail_url } }),
        collectionIds.length > 0 && supabase.from('bit_collections').select('id, thumbnail_url, data').in('id', collectionIds)
          .then(({ data: colls }: { data: { id: string; thumbnail_url: string | null; data?: { thumbnail?: string | null } }[] | null }) => { for (const c of colls ?? []) { const t = c.thumbnail_url || c.data?.thumbnail; if (t) thumbnailMap[c.id] = t } }),
        avatarIds.length > 0 && supabase.from('avatars').select('id, thumbnail_url').in('id', avatarIds)
          .then(({ data: avs }: { data: { id: string; thumbnail_url: string | null }[] | null }) => { for (const a of avs ?? []) { if (a.thumbnail_url) thumbnailMap[a.id] = a.thumbnail_url } }),
      ])
    }

    const listings: MarketplaceListingCard[] = (data ?? []).map((row: any) => {
      const thumbKey = row.bit_id ?? row.bit_ids?.[0] ?? row.avatar_id
      const previewImages: string[] = row.preview_images?.length
        ? row.preview_images
        : (thumbKey && thumbnailMap[thumbKey] ? [thumbnailMap[thumbKey]] : [])
      return {
      id: row.id,
      itemType: row.item_type,
      creatorId: row.creator_id,
      creatorName: creatorMap[row.creator_id]?.display_name ?? undefined,
      creatorVerified: creatorMap[row.creator_id]?.is_verified ?? false,
      title: row.title,
      priceUsd: Number(row.price_usd),
      previewImages,
      tags: row.tags ?? [],
      source: row.source ?? 'hand-crafted',
      commercialUse: row.commercial_use ?? true,
      compatiblePlatforms: row.compatible_platforms ?? [],
      platformStats: row.platform_stats ?? undefined,
      purchaseCount: row.purchase_count ?? 0,
      averageRating: row.average_rating != null ? Number(row.average_rating) : undefined,
      reviewCount: row.review_count ?? 0,
      createdAt: row.created_at,
    }})

    const result: BrowseResult = {
      listings,
      total,
      page,
      limit,
      hasMore: offset + listings.length < total,
    }

    return NextResponse.json(result, {
      headers: {
        // Allow CDN caching for 60 seconds (listings change infrequently)
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      },
    })
  } catch (error) {
    console.error('[marketplace/browse] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
