import { auth } from '@clerk/nextjs/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import type { CreatorProfile, MarketplaceListing } from '@/lib/types/marketplace'
import CreatorDashboardClient from './CreatorDashboardClient'

export const metadata = {
  title: 'Creator Dashboard — Atomic Rig',
}

async function fetchCreatorProfile(userId: string): Promise<CreatorProfile | null> {
  const supabase = getSupabaseAdmin()
  const { data, error } = await supabase
    .from('creator_accounts')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle()

  if (error || !data) return null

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
}

async function fetchCreatorListings(userId: string): Promise<MarketplaceListing[]> {
  const supabase = getSupabaseAdmin()
  const { data, error } = await supabase
    .from('marketplace_items')
    .select(`
      id, item_type, creator_id, title, description, price_usd,
      preview_images, tags, source, commercial_use,
      compatible_platforms, platform_stats,
      status, rejection_reason,
      view_count, purchase_count, total_revenue,
      average_rating, review_count,
      created_at, updated_at, approved_at
    `)
    .eq('creator_id', userId)
    .order('created_at', { ascending: false })

  if (error || !data) return []

  return data.map((row: any): MarketplaceListing => ({
    id: row.id,
    itemType: row.item_type,
    creatorId: row.creator_id,
    title: row.title,
    description: row.description ?? undefined,
    priceUsd: Number(row.price_usd),
    previewImages: row.preview_images ?? [],
    tags: row.tags ?? [],
    source: row.source ?? 'hand-crafted',
    commercialUse: row.commercial_use ?? true,
    compatiblePlatforms: row.compatible_platforms ?? [],
    platformStats: row.platform_stats ?? undefined,
    status: row.status,
    rejectionReason: row.rejection_reason ?? undefined,
    viewCount: row.view_count ?? 0,
    purchaseCount: row.purchase_count ?? 0,
    totalRevenue: Number(row.total_revenue ?? 0),
    averageRating: row.average_rating ? Number(row.average_rating) : undefined,
    reviewCount: row.review_count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    approvedAt: row.approved_at ?? undefined,
  }))
}

export default async function CreatorDashboardPage() {
  const { userId } = await auth()
  if (!userId) redirect('/sign-in?redirect_url=/creator/dashboard')

  const [profile, listings] = await Promise.all([
    fetchCreatorProfile(userId),
    fetchCreatorListings(userId),
  ])

  // Not a creator yet — send to onboarding
  if (!profile) redirect('/creator/onboard')

  return <CreatorDashboardClient profile={profile} listings={listings} />
}
