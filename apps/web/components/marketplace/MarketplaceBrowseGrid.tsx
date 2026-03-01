'use client'

import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import MarketplaceListingCard from './MarketplaceListingCard'
import type { MarketplaceListingCard as ListingCard, BrowseResult } from '@/lib/types/marketplace'

const BODY_REGIONS = ['All', 'Head', 'Torso', 'Arms', 'Hands', 'Legs', 'Feet'] as const

interface Props {
  result: BrowseResult
}

function SkeletonCard() {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden animate-pulse">
      <div className="aspect-square bg-slate-100" />
      <div className="p-3 space-y-2">
        <div className="h-3.5 bg-slate-100 rounded-full w-3/4" />
        <div className="h-3 bg-slate-100 rounded-full w-1/2" />
        <div className="h-3 bg-slate-100 rounded-full w-1/3 mt-2" />
      </div>
    </div>
  )
}

export function BrowseGridSkeleton() {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      {Array.from({ length: 12 }).map((_, i) => <SkeletonCard key={i} />)}
    </div>
  )
}

export default function MarketplaceBrowseGrid({ result }: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const { listings, total, page, limit, hasMore } = result
  const totalPages = Math.ceil(total / limit)

  const activeRegion = searchParams.get('bodyRegion') ?? 'All'

  function setRegion(region: string) {
    const params = new URLSearchParams(searchParams.toString())
    if (region === 'All') {
      params.delete('bodyRegion')
    } else {
      params.set('bodyRegion', region)
    }
    params.delete('page')
    router.push(`${pathname}?${params.toString()}`)
  }

  function goToPage(p: number) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('page', String(p))
    router.push(`${pathname}?${params.toString()}`)
  }

  return (
    <div className="space-y-4">

      {/* Body-region pills */}
      <div className="flex overflow-x-auto gap-1.5 pb-1" style={{ scrollbarWidth: 'none' }}>
        {BODY_REGIONS.map(region => {
          const isActive = region === 'All' ? activeRegion === 'All' : activeRegion === region
          return (
            <button
              key={region}
              onClick={() => setRegion(region)}
              className={`px-3 py-1.5 text-xs font-bold uppercase tracking-widest rounded-full whitespace-nowrap transition-all flex-shrink-0 border ${
                isActive
                  ? 'bg-blue-100/80 text-blue-700 border-blue-200'
                  : 'text-slate-400 hover:text-slate-600 border-transparent hover:border-blue-100 bg-white'
              }`}
            >
              {region}
            </button>
          )
        })}
      </div>

      {listings.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <svg className="w-12 h-12 text-slate-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10" />
          </svg>
          <p className="text-slate-500 font-medium">No listings found</p>
          <p className="text-slate-400 text-sm mt-1">Try adjusting your filters</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Count */}
          <p className="text-sm text-slate-500">
            {total.toLocaleString()} {total === 1 ? 'listing' : 'listings'}
          </p>

          {/* Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {listings.map((listing: ListingCard) => (
              <MarketplaceListingCard key={listing.id} listing={listing} />
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <button
                onClick={() => goToPage(page - 1)}
                disabled={page <= 1}
                className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg text-slate-600 hover:border-blue-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                ← Previous
              </button>
              <span className="text-sm text-slate-500 px-2">
                Page {page} of {totalPages}
              </span>
              <button
                onClick={() => goToPage(page + 1)}
                disabled={!hasMore}
                className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg text-slate-600 hover:border-blue-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Next →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
