import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { clerkClient } from '@clerk/nextjs/server'

/**
 * GET /api/admin/beta-signups/lookup-clerk?email=...
 *
 * Looks up a Clerk user by email address and returns their user ID.
 * Used by the admin Grant Tier UI to auto-fill the Clerk user ID field
 * when the email-based lookup in the approval flow failed.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(req.url)
  const email = searchParams.get('email')?.trim().toLowerCase()

  if (!email) {
    return NextResponse.json({ error: 'email required' }, { status: 400 })
  }

  const clerk = await clerkClient()
  const result = await clerk.users.getUserList({ emailAddress: [email] })
  const user = result.data[0]

  if (!user) {
    return NextResponse.json({ found: false })
  }

  const primaryEmail = user.emailAddresses.find(
    (e) => e.id === user.primaryEmailAddressId,
  )?.emailAddress

  return NextResponse.json({
    found: true,
    clerkUserId: user.id,
    email: primaryEmail ?? null,
    tier: (user.publicMetadata as Record<string, unknown>).tier ?? null,
  })
}
