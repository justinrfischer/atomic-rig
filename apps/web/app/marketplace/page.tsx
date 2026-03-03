import { Suspense } from 'react'
import Link from 'next/link'
import type { Metadata } from 'next'
import type { BrowseResult } from '@/lib/types/marketplace'
import MarketplaceBrowseGrid, { BrowseGridSkeleton } from '@/components/marketplace/MarketplaceBrowseGrid'
import MarketplaceFilters from '@/components/marketplace/MarketplaceFilters'

export const metadata: Metadata = {
  title: 'Marketplace — Atomic Rig',
  description: 'Browse and buy VRChat-ready avatar bits, collections, and full avatars.',
}

interface SearchParams {
  page?: string
  itemType?: string
  platform?: string | string[]
  minPrice?: string
  maxPrice?: string
  sort?: string
  source?: string
  q?: string
  bodyRegion?: string
}

async function fetchListings(searchParams: SearchParams): Promise<BrowseResult> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  const params = new URLSearchParams()

  if (searchParams.page) params.set('page', searchParams.page)
  if (searchParams.itemType) params.set('itemType', searchParams.itemType)
  if (searchParams.sort) params.set('sort', searchParams.sort)
  if (searchParams.source) params.set('source', searchParams.source)
  if (searchParams.minPrice) params.set('minPrice', searchParams.minPrice)
  if (searchParams.maxPrice) params.set('maxPrice', searchParams.maxPrice)
  if (searchParams.q) params.set('q', searchParams.q)
  if (searchParams.bodyRegion) {
    params.set('tags', searchParams.bodyRegion)
  }

  const platforms = Array.isArray(searchParams.platform)
    ? searchParams.platform
    : searchParams.platform
    ? [searchParams.platform]
    : []
  platforms.forEach(p => params.append('platform', p))

  const res = await fetch(`${appUrl}/api/marketplace/browse?${params.toString()}`, {
    next: { revalidate: 60 },
  })

  if (!res.ok) {
    return { listings: [], total: 0, page: 1, limit: 24, hasMore: false }
  }

  const data = await res.json()
  return data ?? { listings: [], total: 0, page: 1, limit: 24, hasMore: false }
}

async function BrowseResults({ searchParams }: { searchParams: SearchParams }) {
  const result = await fetchListings(searchParams)
  return <MarketplaceBrowseGrid result={result} />
}

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const params = await searchParams
  const q = params.q ?? ''

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-slate-200/60 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-4">
          <Link href="/" className="text-slate-700 hover:text-blue-600 transition-colors text-sm font-medium">
            ← Editor
          </Link>
          <span className="text-slate-300">|</span>
          <h1 className="text-base font-bold text-slate-800">Marketplace</h1>

          {/* Search */}
          <form method="GET" action="/marketplace" className="flex-1 max-w-md ml-auto">
            <div className="relative">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Search bits, collections, avatars…"
                className="w-full pl-9 pr-4 py-2 text-sm bg-slate-100 border border-slate-200 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-300 focus:bg-white transition-colors"
              />
            </div>
          </form>

          {/* Sell CTA */}
          <Link
            href="/creator/onboard"
            className="hidden sm:flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Sell on Marketplace
          </Link>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex gap-8">
        {/* Filters sidebar */}
        <aside className="w-56 shrink-0 hidden md:block">
          <div className="sticky top-20 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <Suspense>
                <MarketplaceFilters />
              </Suspense>
            </div>
            {/* Creator sell CTA */}
            <div className="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-2xl border border-emerald-200 p-5">
              <p className="text-xs font-bold text-emerald-800 mb-1">Want to sell?</p>
              <p className="text-xs text-emerald-700 mb-3 leading-relaxed">You keep 70% of every sale — paid out at the end of each month.</p>
              <Link
                href="/creator/onboard"
                className="block text-center px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
              >
                Start Selling
              </Link>
            </div>
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 min-w-0">
          {q && (
            <p className="text-sm text-slate-500 mb-4">
              Search results for <span className="font-medium text-slate-800">&ldquo;{q}&rdquo;</span>
            </p>
          )}
          <Suspense fallback={<BrowseGridSkeleton />}>
            <BrowseResults searchParams={params} />
          </Suspense>
        </main>
      </div>
    </div>
  )
}
