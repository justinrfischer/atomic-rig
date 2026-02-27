/**
 * Next.js Middleware
 *
 * Responsibilities:
 * 1. Clerk authentication — protects all routes except the public allowlist.
 *    API routes get 401; page routes get redirected to the Clerk sign-in page.
 * 2. Rate limiting — via Upstash Redis (sliding window, per user or IP).
 *    Requires UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in env.
 *    If those vars are absent (local dev without Upstash) rate limiting is skipped gracefully.
 */

import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

// ---------------------------------------------------------------------------
// Public routes — accessible without authentication
// ---------------------------------------------------------------------------
const isPublicRoute = createRouteMatcher([
  '/api/webhooks/(.*)',        // Stripe webhooks — Stripe calls these directly
  '/api/marketplace/browse(.*)', // Public marketplace browsing
  '/api/sentry-test(.*)',     // Sentry diagnostic
])

// ---------------------------------------------------------------------------
// Upstash rate limiters
// Initialised lazily so middleware doesn't fail if env vars are absent.
// ---------------------------------------------------------------------------
let redis: Redis | null = null
let limiters: Record<string, Ratelimit> | null = null

function getLimiters() {
  if (limiters) return limiters
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    return null
  }
  redis = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
  })
  limiters = {
    // 5 generation jobs per minute per user (expensive GPU calls)
    'generate':  new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(5, '1 m'),  analytics: true }),
    // 10 purchase attempts per minute per user
    'purchase':  new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(10, '1 m'), analytics: true }),
    // 60 browse requests per minute per IP (anonymous public endpoint)
    'browse':    new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(60, '1 m'), analytics: true }),
    // 30 requests per minute per user for all other API routes
    'general':   new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(30, '1 m'), analytics: true }),
  }
  return limiters
}

function pickLimiter(pathname: string, l: Record<string, Ratelimit>) {
  if (pathname.startsWith('/api/generate-3d'))        return { limiter: l['generate'], prefix: 'gen' }
  if (pathname.startsWith('/api/purchase-credits'))   return { limiter: l['purchase'], prefix: 'pay' }
  if (pathname.startsWith('/api/marketplace/browse')) return { limiter: l['browse'],   prefix: 'browse' }
  if (pathname.startsWith('/api/'))                   return { limiter: l['general'],  prefix: 'api' }
  return null
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
export default clerkMiddleware(async (auth, request) => {
  const { pathname } = request.nextUrl

  // --- Rate limiting (runs before auth to block floods early) ---------------
  const l = getLimiters()
  if (l) {
    const config = pickLimiter(pathname, l)
    if (config) {
      const { userId } = await auth()
      const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
      const identifier = `${config.prefix}:${userId ?? ip}`

      const { success, remaining, reset } = await config.limiter.limit(identifier)
      if (!success) {
        return NextResponse.json(
          { error: 'Too many requests. Please slow down.' },
          {
            status: 429,
            headers: {
              'Retry-After':          String(Math.ceil((reset - Date.now()) / 1000)),
              'X-RateLimit-Remaining': '0',
            },
          }
        )
      }
    }
  }

  // --- Auth protection -------------------------------------------------------
  if (!isPublicRoute(request)) {
    await auth.protect()
  }
})

export const config = {
  matcher: [
    // Skip Next.js internals and static assets
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    // Always run for API routes
    '/(api|trpc)(.*)',
  ],
}
