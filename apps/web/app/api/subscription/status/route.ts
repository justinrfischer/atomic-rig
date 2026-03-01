/**
 * API Route: Subscription Status
 *
 * GET /api/subscription/status — Returns the current user's subscription tier.
 *
 * Reads from session claims (baked in by Clerk session token customisation).
 * No external API call needed — the tier is embedded in the JWT.
 */

import { auth } from '@clerk/nextjs/server'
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

  const tier = getSessionTier(sessionClaims as Record<string, unknown>)

  return NextResponse.json({
    success: true,
    tier,
    userId,
  })
}
