/**
 * API Route: Public Creator Profile
 *
 * GET /api/marketplace/creator/[userId]/profile
 *   — Returns public-facing creator profile (no auth required).
 */

import { NextResponse } from 'next/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import type { CreatorProfile } from '@/lib/types/marketplace'

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  try {
    const { userId } = await params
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
      console.error('[creator/profile] supabase error:', error)
      return NextResponse.json({ error: 'Failed to fetch profile' }, { status: 500 })
    }

    if (!data) {
      return NextResponse.json({ error: 'Creator not found' }, { status: 404 })
    }

    const profile: CreatorProfile = {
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
      totalRevenue: data.total_revenue,
      pendingPayout: data.pending_payout,
      lifetimePayout: data.lifetime_payout,
      commissionRate: data.commission_rate,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    }

    return NextResponse.json({ profile })
  } catch (err) {
    console.error('[creator/profile] unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
