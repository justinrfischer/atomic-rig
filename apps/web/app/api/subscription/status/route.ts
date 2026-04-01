/**
 * API Route: Subscription Status
 *
 * GET /api/subscription/status — Returns the current user's subscription tier.
 *
 * Reads from session claims (baked in by Clerk session token customisation).
 * No external API call needed — the tier is embedded in the JWT.
 *
 * Also handles lazy downgrade of expired VIP Pro trials: if the JWT says 'pro'
 * but pro_trial_expires_at is in the past, clears the tier in Clerk metadata
 * and returns 'free'.
 */

import { auth, clerkClient } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'
import { getSessionTier } from '@/lib/auth'

export async function GET() {
  const { userId, sessionClaims } = await auth()

  if (!userId) {
    return NextResponse.json(
      { success: false, error: 'Authentication required' },
      { status: 401 }
    )
  }

  const claims = sessionClaims as Record<string, unknown>
  const tier = getSessionTier(claims)

  // Lazy downgrade: if JWT still says 'pro' but the VIP trial has expired,
  // clear the Clerk metadata so the next JWT refresh will reflect 'free'.
  if (claims?.tier === 'pro' && tier === 'free') {
    const client = await clerkClient()
    await client.users.updateUserMetadata(userId, {
      publicMetadata: { tier: 'free', pro_trial_expires_at: null },
    }).catch((err) => {
      console.error('[subscription/status] Failed to downgrade expired trial:', err)
    })
  }

  return NextResponse.json({
    success: true,
    tier,
    userId,
  })
}
