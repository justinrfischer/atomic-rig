/**
 * DEV-ONLY Admin Route: Set Tier
 *
 * POST /api/admin/set-tier
 * Body: { userId?: string, tier: 'free' | 'beta' | 'pro' | 'dev' | 'studio' }
 *
 * Sets publicMetadata.tier on a Clerk user without going through Stripe.
 * Blocked in production — only works when NODE_ENV === 'development'.
 *
 * If userId is omitted, sets the tier on the currently authenticated user.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, clerkClient } from '@clerk/nextjs/server'

const VALID_TIERS = ['free', 'beta', 'pro', 'dev', 'studio'] as const
type Tier = typeof VALID_TIERS[number]

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: 'Only available in development' }, { status: 403 })
  }

  const { userId: callerUserId } = await auth()
  if (!callerUserId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const body = await req.json()
  const tier: Tier = body.tier
  const targetUserId: string = body.userId ?? callerUserId

  if (!VALID_TIERS.includes(tier)) {
    return NextResponse.json(
      { error: `Invalid tier. Must be one of: ${VALID_TIERS.join(', ')}` },
      { status: 400 }
    )
  }

  const client = await clerkClient()
  await client.users.updateUserMetadata(targetUserId, {
    publicMetadata: { tier },
  })

  return NextResponse.json({ success: true, userId: targetUserId, tier })
}
