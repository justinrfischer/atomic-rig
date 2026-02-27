/**
 * API Route: Creator Onboarding Return
 *
 * GET /api/marketplace/creator/onboard/return
 *   — Handles the redirect from Stripe after the Express Connect onboarding flow.
 *     Retrieves the account from Stripe to check whether charges/payouts are enabled,
 *     updates creator_accounts, then redirects to the creator dashboard.
 *
 * Stripe calls this URL after the merchant completes (or abandons) onboarding.
 * The URL does NOT contain a session token — we retrieve the account state directly.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import Stripe from 'stripe'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'

function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set')
  return new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2026-01-28.clover' })
}

export async function GET(_request: NextRequest) {
  const base = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.redirect(`${base}/sign-in`)
    }

    const supabase = getSupabaseAdmin()

    const { data: creator } = await supabase
      .from('creator_accounts')
      .select('stripe_account_id')
      .eq('user_id', userId)
      .maybeSingle()

    if (!creator?.stripe_account_id) {
      return NextResponse.redirect(`${base}/creator/onboard?error=no_account`)
    }

    const stripe = getStripe()
    const account = await stripe.accounts.retrieve(creator.stripe_account_id)

    const onboardingComplete = account.details_submitted === true
    const chargesEnabled = account.charges_enabled === true
    const payoutsEnabled = account.payouts_enabled === true

    await supabase
      .from('creator_accounts')
      .update({
        stripe_onboarding_complete: onboardingComplete,
        stripe_details_submitted: onboardingComplete,
        stripe_charges_enabled: chargesEnabled,
        stripe_payouts_enabled: payoutsEnabled,
        payout_enabled: payoutsEnabled,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)

    const destination = onboardingComplete
      ? `${base}/creator/dashboard?onboarded=true`
      : `${base}/creator/onboard?incomplete=true`

    return NextResponse.redirect(destination)
  } catch (error) {
    console.error('[marketplace/creator/onboard/return] Error:', error)
    const base = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    return NextResponse.redirect(`${base}/creator/onboard?error=server`)
  }
}
