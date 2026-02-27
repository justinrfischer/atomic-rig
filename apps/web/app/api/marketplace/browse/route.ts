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
    const minPrice = searchParams.get('minPrice') ? Number(searchParams.get('minPrice')) : undefined
    const maxPrice = searchParams.get('maxPrice') ? Number(searchParams.get('maxPrice')) : undefined
    const rawTags = searchParams.get('tags')
    const tags = rawTags ? rawTags.split(',').map((t) => t.trim()).filter(Boolean) : undefined
    const source = searchParams.get('source') ?? undefined
    const sort = searchParams.get('sort') ?? 'newest'
    const q = searchParams.get('q')?.trim() ?? undefined

    const supabase = getSupabaseAdmin()

    // Base query — always filter to active listings
    let query = supabase
      .from('marketplace_items')
      .select(
        `
        id, item_type, creator_id, title, price_usd,
        preview_images, tags, source, commercial_use,
        compatible_platforms, platform_stats,
        purchase_count, average_rating, review_count,
        created_at,
        creator_accounts ( display_name, is_verified )
        `,
        { count: 'exact' }
      )
      .eq('status', 'active')

    // --- Filters ---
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
    query = query.range(offset, offset + limit - 1)

    const { data, count, error } = await query

    if (error) {
      console.error('[marketplace/browse] Supabase error:', error)
      return NextResponse.json({ error: 'Failed to fetch listings' }, { status: 500 })
    }

    const total = count ?? 0

    const listings: MarketplaceListingCard[] = (data ?? []).map((row: any) => ({
      id: row.id,
      itemType: row.item_type,
      creatorId: row.creator_id,
      creatorName: row.creator_accounts?.display_name ?? undefined,
      creatorVerified: row.creator_accounts?.is_verified ?? false,
      title: row.title,
      priceUsd: Number(row.price_usd),
      previewImages: row.preview_images ?? [],
      tags: row.tags ?? [],
      source: row.source ?? 'hand-crafted',
      commercialUse: row.commercial_use ?? true,
      compatiblePlatforms: row.compatible_platforms ?? [],
      platformStats: row.platform_stats ?? undefined,
      purchaseCount: row.purchase_count ?? 0,
      averageRating: row.average_rating != null ? Number(row.average_rating) : undefined,
      reviewCount: row.review_count ?? 0,
      createdAt: row.created_at,
    }))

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
