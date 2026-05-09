import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import type { CreatorProfile, MarketplaceListingCard as ListingCard } from '@/lib/types/marketplace'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import MarketplaceListingCard from '@/components/marketplace/MarketplaceListingCard'

async function fetchCreatorProfile(userId: string): Promise<CreatorProfile | null> {
  try {
    const supabase = getSupabaseAdmin()
    const { data, error } = await supabase
      .from('creator_accounts')
      .select(
        `user_id, display_name, bio, avatar_url,
         is_verified, creator_tier, terms_accepted, payout_enabled,
         stripe_account_id, stripe_onboarding_complete, stripe_charges_enabled, stripe_payouts_enabled,
         total_sales, total_revenue, pending_payout, lifetime_payout,
         commission_rate, created_at, updated_at`
      )
      .eq('user_id', userId)
      .maybeSingle()

    if (error) {
      console.error('[creator-storefront] profile fetch error:', error)
      return null
    }
    if (!data) return null

    return {
      userId: data.user_id,
      displayName: data.display_name,
      bio: data.bio ?? undefined,
      avatarUrl: data.avatar_url ?? undefined,
      isVerified: data.is_verified,
      creatorTier: data.creator_tier,
      termsAccepted: data.terms_accepted,
      payoutEnabled: data.payout_enabled,
      stripeAccountId: data.stripe_account_id ?? undefined,
      stripeOnboardingComplete: data.stripe_onboarding_complete,
      stripeChargesEnabled: data.stripe_charges_enabled,
      stripePayoutsEnabled: data.stripe_payouts_enabled,
      totalSales: data.total_sales,
      totalRevenue: Number(data.total_revenue),
      pendingPayout: Number(data.pending_payout),
      lifetimePayout: Number(data.lifetime_payout),
      commissionRate: Number(data.commission_rate),
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    }
  } catch (err) {
    console.error('[creator-storefront] unexpected profile error:', err)
    return null
  }
}

async function fetchCreatorListings(creatorId: string): Promise<{ listings: ListingCard[]; total: number }> {
  try {
    const supabase = getSupabaseAdmin()
    const { data, count, error } = await supabase
      .from('marketplace_items')
      .select(
        `id, item_type, creator_id, title, price_usd,
         preview_images, tags, source, commercial_use,
         compatible_platforms, platform_stats,
         purchase_count, average_rating, review_count, created_at`,
        { count: 'exact' }
      )
      .eq('creator_id', creatorId)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(24)

    if (error) {
      console.error('[creator-storefront] listings fetch error:', error)
      return { listings: [], total: 0 }
    }

    const listings: ListingCard[] = (data ?? []).map((row: any) => ({
      id: row.id,
      itemType: row.item_type,
      creatorId: creatorId,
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

    return { listings, total: count ?? listings.length }
  } catch (err) {
    console.error('[creator-storefront] unexpected listings error:', err)
    return { listings: [], total: 0 }
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ userId: string }>
}): Promise<Metadata> {
  const { userId } = await params
  const profile = await fetchCreatorProfile(userId)
  if (!profile) return { title: 'Creator Not Found — Atomic Rig' }
  return {
    title: `${profile.displayName} — Atomic Rig Marketplace`,
    description: profile.bio ?? `Browse ${profile.displayName}'s avatar parts on Atomic Rig.`,
  }
}

export default async function CreatorStorefrontPage({
  params,
}: {
  params: Promise<{ userId: string }>
}) {
  const { userId } = await params
  const [profile, listingsResult] = await Promise.all([
    fetchCreatorProfile(userId),
    fetchCreatorListings(userId),
  ])

  if (!profile) notFound()

  const { listings, total: listingsTotal } = listingsResult

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Nav */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-slate-200/60 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
          <Link href="/marketplace" className="text-sm text-slate-600 hover:text-blue-600 transition-colors">
            ← Marketplace
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
        {/* Creator header */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 flex items-start gap-5">
          <div className="w-16 h-16 rounded-full bg-slate-200 overflow-hidden shrink-0">
            {profile.avatarUrl ? (
              <Image
                src={profile.avatarUrl}
                alt={profile.displayName}
                width={64}
                height={64}
                className="object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-slate-400 text-xl font-bold">
                {profile.displayName[0]?.toUpperCase()}
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900">{profile.displayName}</h1>
              {profile.isVerified && (
                <span className="flex items-center gap-1 text-xs text-blue-600 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                  Verified
                </span>
              )}
              {profile.creatorTier !== 'standard' && (
                <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${profile.creatorTier === 'partner' ? 'bg-violet-50 text-violet-700 border-violet-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                  {profile.creatorTier.charAt(0).toUpperCase() + profile.creatorTier.slice(1)}
                </span>
              )}
            </div>
            {profile.bio && (
              <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">{profile.bio}</p>
            )}
            <div className="flex gap-5 mt-3 text-xs text-slate-400">
              <span><span className="font-semibold text-slate-700">{listingsTotal}</span> listings</span>
              <span><span className="font-semibold text-slate-700">{profile.totalSales}</span> sales</span>
            </div>
          </div>
        </div>

        {/* Listings grid */}
        <div>
          <h2 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-4">
            Listings ({listingsTotal})
          </h2>
          {listings.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <p>No active listings yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {listings.map(listing => (
                <MarketplaceListingCard key={listing.id} listing={listing} />
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
