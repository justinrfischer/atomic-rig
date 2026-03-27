/**
 * Dual-mode API Authentication
 *
 * Supports two authentication paths:
 *   1. Static API key (env var) — for MCP agents / machine clients
 *   2. Clerk browser session — for existing web app routes
 *
 * Usage in an API route:
 *   const userId = await getAuthenticatedUserId(request)
 *   if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
 *
 * Phase 1: hardcoded env-var key for local proof-of-concept.
 * Phase 2: replace with DB-backed SHA-256 key lookup (see task 10).
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest } from 'next/server'

/**
 * Returns the authenticated userId or null.
 *
 * Auth order:
 *   1. `Authorization: Bearer <ATOMIC_RIG_INTERNAL_API_KEY>` → returns ATOMIC_RIG_INTERNAL_USER_ID
 *   2. Clerk session cookie / JWT → returns Clerk userId
 *   3. Neither → returns null
 */
export async function getAuthenticatedUserId(
  req: Request | NextRequest
): Promise<string | null> {
  // 1 — Static API key (MCP / machine clients)
  const apiKey = process.env.ATOMIC_RIG_INTERNAL_API_KEY
  const internalUserId = process.env.ATOMIC_RIG_INTERNAL_USER_ID

  if (apiKey && internalUserId) {
    const authHeader = req.headers.get('authorization') ?? ''
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
    if (bearer && bearer === apiKey) {
      return internalUserId
    }
  }

  // 2 — Clerk browser session
  try {
    const { userId } = await auth()
    return userId ?? null
  } catch {
    return null
  }
}
