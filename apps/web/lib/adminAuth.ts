/**
 * Admin Auth Helper
 *
 * Verifies that the current Clerk session belongs to a user with
 * `publicMetadata.role === 'admin'`.
 *
 * Usage (in an API route):
 *   const adminResult = await requireAdminAuth()
 *   if (adminResult instanceof Response) return adminResult
 *   const { userId } = adminResult
 *
 * To grant a user admin access:
 *   In Clerk Dashboard → Users → select user → Metadata (public) → add:
 *   { "role": "admin" }
 */

import { auth, clerkClient } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'

export interface AdminAuthResult {
  userId: string
}

/**
 * Require admin authentication.
 * Returns `{ userId }` for admins or a NextResponse (401/403) for non-admins.
 */
export async function requireAdminAuth(): Promise<AdminAuthResult | NextResponse> {
  const { userId } = await auth()

  if (!userId) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  try {
    const client = await clerkClient()
    const user = await client.users.getUser(userId)
    const role = user.publicMetadata?.role

    if (role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    return { userId }
  } catch (err) {
    console.error('[adminAuth] Failed to verify admin role:', err)
    return NextResponse.json({ error: 'Failed to verify permissions' }, { status: 500 })
  }
}
