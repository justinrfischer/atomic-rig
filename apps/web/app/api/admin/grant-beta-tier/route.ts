import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { clerkClient } from '@clerk/nextjs/server'

/**
 * POST /api/admin/grant-beta-tier
 *
 * Directly sets tier: 'beta' on a Clerk user by user ID.
 * Use this when the email-based lookup in the approval flow fails
 * (e.g. the user signed up to Clerk with a different email than
 * what they submitted in the waitlist form).
 *
 * Body: { clerkUserId: string }
 */
export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth instanceof NextResponse) return auth

  let body: { clerkUserId?: string }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }

  const { clerkUserId } = body
  if (!clerkUserId?.trim()) {
    return NextResponse.json({ error: 'clerkUserId required' }, { status: 400 })
  }

  const clerk = await clerkClient()

  let user
  try {
    user = await clerk.users.getUser(clerkUserId.trim())
  } catch {
    return NextResponse.json({ error: 'Clerk user not found' }, { status: 404 })
  }

  await clerk.users.updateUserMetadata(user.id, {
    publicMetadata: { ...user.publicMetadata, tier: 'beta' },
  })

  const primaryEmail = user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress

  return NextResponse.json({
    success: true,
    clerkUserId: user.id,
    email: primaryEmail ?? null,
    tier: 'beta',
  })
}
