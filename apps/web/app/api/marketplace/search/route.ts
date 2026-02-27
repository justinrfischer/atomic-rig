/**
 * API Route: Marketplace Search
 *
 * GET /api/marketplace/search?q=...
 *   — Thin wrapper over /api/marketplace/browse that prioritises full-text rank.
 *     Forwards all params to browse; sets sort=newest as default when a query is
 *     present (Postgres textSearch rank influence is implicit in the results set).
 *
 * All browse query params are supported. `q` is required.
 */

import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const q = searchParams.get('q')?.trim()

  if (!q) {
    return NextResponse.json(
      { error: 'q parameter is required for search.' },
      { status: 400 }
    )
  }

  // Build the URL for the browse endpoint on the same origin
  const browseUrl = new URL('/api/marketplace/browse', request.url)

  // Forward all existing params
  searchParams.forEach((value, key) => {
    browseUrl.searchParams.set(key, value)
  })

  // Default sort to 'newest' for search results (full-text rank already filters relevance)
  if (!browseUrl.searchParams.has('sort')) {
    browseUrl.searchParams.set('sort', 'newest')
  }

  // Proxy the request internally
  const response = await fetch(browseUrl.toString(), {
    method: 'GET',
    headers: {
      // Preserve any auth headers if present (browse is public but be safe)
      ...(request.headers.get('authorization')
        ? { authorization: request.headers.get('authorization')! }
        : {}),
    },
  })

  const body = await response.json()

  return NextResponse.json(body, {
    status: response.status,
    headers: {
      'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120',
    },
  })
}
