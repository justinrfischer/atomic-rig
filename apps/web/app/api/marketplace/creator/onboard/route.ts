/**
 * API Route: Creator Onboarding
 *
 * POST /api/marketplace/creator/onboard
 *   — Creates or retrieves a Stripe Connect Express account for the user,
 *     returns the Stripe onboarding URL, and upserts a creator_accounts row.
 *
 * NOTE: Stripe Connect (Pre-Phase 0.5) must be enabled in the Stripe Dashboard
 *       and STRIPE_CONNECT_CLIENT_ID + STRIPE_CONNECT_RETURN_URL must be set
 *       in env vars before this route becomes functional.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import Stripe from 'stripe'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'

function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error('STRIPE_SECRET_KEY is not set')
  }
  return new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2026-02-25.clover' })
}

function getReturnUrl() {
  const base = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  return `${base}/api/marketplace/creator/onboard/return`
}

function getRefreshUrl() {
  const base = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  return `${base}/creator/onboard?refresh=true`
}

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const body = await request.json().catch(() => ({}))
    const { displayName, bio, termsAccepted } = body

    if (!termsAccepted) {
      return NextResponse.json(
        { error: 'You must accept the creator terms of service to proceed.' },
        { status: 400 }
      )
    }

    if (!displayName || typeof displayName !== 'string' || displayName.trim().length < 2) {
      return NextResponse.json(
        { error: 'A display name (at least 2 characters) is required.' },
        { status: 400 }
      )
    }

    const supabase = getSupabaseAdmin()

    // Fetch existing creator_accounts row (if any)
    const { data: existing } = await supabase
      .from('creator_accounts' as any)
      .select('user_id, stripe_account_id, stripe_onboarding_complete')
      .eq('user_id', userId)
      .maybeSingle()

    let stripeAccountId: string = existing?.stripe_account_id || ''

    // TODO (Pre-Phase 0.5): Stripe Connect must be enabled before this works.
    //   Set STRIPE_CONNECT_CLIENT_ID and STRIPE_CONNECT_RETURN_URL in env.
    if (!stripeAccountId) {
      if (!process.env.STRIPE_SECRET_KEY) {
        return NextResponse.json(
          { error: 'Stripe is not configured. Contact support.' },
          { status: 503 }
        )
      }

      const stripe = getStripe()

      const account = await stripe.accounts.create({
        type: 'express',
        metadata: { userId },
      })
      stripeAccountId = account.id
    }

    // Upsert creator_accounts row
    const { error: upsertError } = await supabase
      .from('creator_accounts' as any)
      .upsert(
        {
          user_id: userId,
          display_name: displayName.trim(),
          bio: bio?.trim() || null,
          stripe_account_id: stripeAccountId,
          terms_accepted: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      )

    if (upsertError) {
      console.error('[marketplace/creator/onboard] Upsert error:', upsertError)
      return NextResponse.json({ error: 'Failed to save creator profile.' }, { status: 500 })
    }

    // Generate Stripe onboarding link
    let onboardingUrl: string | null = null

    if (stripeAccountId && !existing?.stripe_onboarding_complete) {
      const stripe = getStripe()

      const accountLink = await stripe.accountLinks.create({
        account: stripeAccountId,
        refresh_url: getRefreshUrl(),
        return_url: getReturnUrl(),
        type: 'account_onboarding',
      })
      onboardingUrl = accountLink.url
    }

    return NextResponse.json({
      success: true,
      stripeAccountId,
      onboardingUrl,
      alreadyOnboarded: existing?.stripe_onboarding_complete === true,
    })
  } catch (error) {
    console.error('[marketplace/creator/onboard] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
