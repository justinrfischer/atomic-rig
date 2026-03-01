import Link from 'next/link'
import Image from 'next/image'
import type { MarketplaceListingCard as ListingCard } from '@/lib/types/marketplace'

interface Props {
  listing: ListingCard
}

const RANK_COLORS: Record<string, string> = {
  Excellent: 'bg-emerald-100 text-emerald-700',
  Good: 'bg-green-100 text-green-700',
  Medium: 'bg-yellow-100 text-yellow-700',
  Poor: 'bg-orange-100 text-orange-700',
  VeryPoor: 'bg-red-100 text-red-700',
}

const TYPE_LABELS: Record<string, string> = {
  bit: 'Bit',
  collection: 'Collection',
  avatar: 'Avatar',
}

export default function MarketplaceListingCard({ listing }: Props) {
  const thumbnail = listing.previewImages[0]
  const pcRank = listing.platformStats?.['vrchat-pc']?.rank
  const questRank = listing.platformStats?.['vrchat-quest']?.rank
  const hasVRC = listing.compatiblePlatforms.some(p => p.startsWith('vrchat'))

  return (
    <Link
      href={`/marketplace/${listing.id}`}
      className="group flex flex-col rounded-2xl border border-slate-200 bg-white hover:border-blue-300 hover:shadow-md transition-all overflow-hidden"
    >
      {/* Thumbnail */}
      <div className="relative aspect-square bg-slate-100 overflow-hidden">
        {thumbnail ? (
          <Image
            src={thumbnail}
            alt={listing.title}
            fill
            className="object-cover group-hover:scale-105 transition-transform duration-300"
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-300">
            <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10" />
            </svg>
          </div>
        )}

        {/* Type badge */}
        <span className="absolute top-2 left-2 text-xs font-medium px-2 py-0.5 rounded-full bg-white/90 text-slate-600 shadow-sm">
          {TYPE_LABELS[listing.itemType] ?? listing.itemType}
        </span>

        {/* AI badge */}
        {listing.source === 'ai-generated' && (
          <span className="absolute top-2 right-2 text-xs font-medium px-2 py-0.5 rounded-full bg-violet-100/90 text-violet-700">
            AI
          </span>
        )}
      </div>

      {/* Body */}
      <div className="p-3 flex flex-col gap-1.5 flex-1">
        <h3 className="text-sm font-semibold text-slate-800 leading-tight line-clamp-2 group-hover:text-blue-700 transition-colors">
          {listing.title}
        </h3>

        {listing.creatorName && (
          <p className="text-xs text-slate-400 flex items-center gap-1">
            {listing.creatorVerified && (
              <svg className="w-3 h-3 text-blue-500 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
            )}
            {listing.creatorName}
          </p>
        )}

        {/* Platform / rank chips */}
        {hasVRC && (pcRank || questRank) && (
          <div className="flex flex-wrap gap-1">
            {pcRank && (
              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${RANK_COLORS[pcRank] ?? 'bg-slate-100 text-slate-600'}`}>
                PC: {pcRank}
              </span>
            )}
            {questRank && (
              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${RANK_COLORS[questRank] ?? 'bg-slate-100 text-slate-600'}`}>
                Quest: {questRank}
              </span>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="mt-auto flex items-center justify-between pt-1">
          <span className="text-sm font-bold text-slate-900">${listing.priceUsd.toFixed(2)}</span>
          <div className="flex items-center gap-1 text-xs text-slate-400">
            {listing.averageRating ? (
              <>
                <svg className="w-3 h-3 text-amber-400" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                </svg>
                {listing.averageRating.toFixed(1)}
              </>
            ) : (
              <span>{listing.purchaseCount} sold</span>
            )}
          </div>
        </div>
      </div>
    </Link>
  )
}
