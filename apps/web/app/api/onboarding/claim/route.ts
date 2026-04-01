/**
 * API Route: VIP Onboarding Claim
 *
 * POST /api/onboarding/claim
 *
 * Grants a 30-day Pro trial and 5 Image-to-3D credits to a new VIP user,
 * then seeds starter Bit Collections and avatars into their account so they
 * have something to build on immediately.
 *
 * Idempotent — returns 409 if the user has already claimed.
 *
 * Success 200: { success: true, creditsGranted: 25, trialDays: 30 }
 * 401: not signed in
 * 409: { alreadyClaimed: true }
 */

import { auth, clerkClient } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'
import { getSupabaseAdminAny } from '@/lib/supabase'
import { seedStarterContent, getSupabaseAdmin } from '@/lib/seedStarterContent'

const TRIAL_CREDITS = 5
const TRIAL_DAYS = 30

export async function POST() {
  const { userId } = await auth()

  if (!userId) {
    return NextResponse.json(
      { success: false, error: 'Authentication required' },
      { status: 401 }
    )
  }

  // Check idempotency — don't double-grant
  const client = await clerkClient()
  const user = await client.users.getUser(userId)
  if (user.publicMetadata?.vip_claimed === true) {
    return NextResponse.json({ alreadyClaimed: true }, { status: 409 })
  }

  // Grant Image-to-3D credits via Supabase RPC (same as Stripe webhook)
  const supabase = getSupabaseAdminAny()
  const { error: creditError } = await supabase.rpc('add_purchased_credits' as any, {
    p_user_id: userId,
    p_credits: TRIAL_CREDITS,
  })

  if (creditError) {
    console.error('[onboarding/claim] Failed to grant credits:', creditError)
    return NextResponse.json(
      { success: false, error: 'Failed to grant credits' },
      { status: 500 }
    )
  }

  // Set Pro trial in Clerk metadata
  const trialExpiresAt = new Date(Date.now() + TRIAL_DAYS * 86_400_000).toISOString()
  await client.users.updateUserMetadata(userId, {
    publicMetadata: {
      tier: 'pro',
      pro_trial_expires_at: trialExpiresAt,
      vip_claimed: true,
    },
  })

  console.log(
    `[onboarding/claim] VIP claim fulfilled for ${userId}: +${TRIAL_CREDITS} credits, Pro trial until ${trialExpiresAt}`
  )

  // Seed starter Bit Collections and avatars — fire-and-forget, non-blocking
  // (avatars were already seeded at user.created via the Clerk webhook;
  //  this re-runs idempotently so any newly added starter items are picked up)
  seedStarterContent(userId, getSupabaseAdmin()).catch(err =>
    console.error('[onboarding/claim] Starter seeding failed (non-fatal):', err)
  )

  return NextResponse.json({
    success: true,
    creditsGranted: TRIAL_CREDITS,
    trialDays: TRIAL_DAYS,
  })
}

