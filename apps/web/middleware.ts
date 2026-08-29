/**
 * Next.js Proxy / Middleware (proxy.ts)
 *
 * Responsibilities:
 * 1. Clerk authentication — protects all routes except the public allowlist.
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
  '/',                              // Homepage / editor — publicly accessible (auth optional)
  '/api/webhooks/(.*)',              // Stripe webhooks — Stripe calls these directly
  '/api/marketplace/browse(.*)',    // Public marketplace browsing
  '/api/marketplace/listings/:id',  // Listing detail — public GET (route enforces auth for mutations)
'/api/share/:id',                 // Share GET — public (POST requires auth, enforced in route)
  '/api/avatars/bones',             // MCP — static bone list, no auth needed
  '/api/bits/catalog(.*)',          // MCP — public bit catalog
  '/marketplace(.*)',               // Marketplace browse pages — public
  '/share/(.*)',                    // Avatar share pages — public
  '/beta(.*)',                       // Beta landing page — public
  '/api/beta-signups',              // Beta signup endpoint — no auth needed
  '/sign-in(.*)',                   // Sign-in page — public (Clerk catch-all)
  '/sign-up(.*)',                   // Sign-up page — public (Clerk catch-all)
  '/upgrade',                       // Pricing page — public so anyone can see plans before signing up
  '/editor',                        // Editor page — public for crawlers/link previews (auth enforced client-side)
])

// ---------------------------------------------------------------------------
// Upstash rate limiters — lazy init so missing env vars don't break local dev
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
    'generate':    new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(5,   '1 m'), analytics: true }),
    'purchase':    new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(10,  '1 m'), analytics: true }),
    'browse':      new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(60,  '1 m'), analytics: true }),
    'share':       new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(10,  '1 h'), analytics: true }),
    'beta':        new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(3,   '1 h'), analytics: true }),
    'collections': new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(120, '1 m'), analytics: true }),
    'assistant':   new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(20,  '1 m'), analytics: true }),
    'general':     new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(30,  '1 m'), analytics: true }),
  }
  return limiters
}

function pickLimiter(pathname: string, l: Record<string, Ratelimit>) {
  if (pathname.startsWith('/api/generate-3d'))        return { limiter: l['generate'],    prefix: 'gen' }
  if (pathname.startsWith('/api/purchase-credits'))   return { limiter: l['purchase'],    prefix: 'pay' }
  if (pathname.startsWith('/api/marketplace/browse')) return { limiter: l['browse'],      prefix: 'browse' }
  if (pathname === '/api/share')                      return { limiter: l['share'],       prefix: 'share' }
  if (pathname === '/api/beta-signups')                return { limiter: l['beta'],        prefix: 'beta' }
  if (pathname.startsWith('/api/bit-collections'))    return { limiter: l['collections'], prefix: 'coll' }
  if (pathname.startsWith('/api/assistant'))          return { limiter: l['assistant'],   prefix: 'asst' }
  if (pathname.startsWith('/api/'))                   return { limiter: l['general'],     prefix: 'api' }
  return null
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
export default clerkMiddleware(async (auth, request) => {
  const { pathname } = request.nextUrl

  // Rate limiting (runs before auth to block floods early)
  const l = getLimiters()
  if (l) {
    const config = pickLimiter(pathname, l)
    if (config) {
      const { userId } = await auth()
      const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
      const identifier = `${config.prefix}:${userId ?? ip}`

      const { success, reset } = await config.limiter.limit(identifier)
      if (!success) {
        return NextResponse.json(
          { error: 'Too many requests. Please slow down.' },
          {
            status: 429,
            headers: {
              'Retry-After':           String(Math.ceil((reset - Date.now()) / 1000)),
              'X-RateLimit-Remaining': '0',
            },
          }
        )
      }
    }
  }

  // Auth protection
  if (!isPublicRoute(request)) {
    if (pathname.startsWith('/api/')) {
      // For API routes, return JSON 401 instead of redirecting to /sign-in.
      // Check API key Bearer token first (MCP / machine clients), then Clerk session.
      const internalApiKey = process.env.ATOMIC_RIG_INTERNAL_API_KEY
      const authHeader = request.headers.get('authorization') ?? ''
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
      const hasValidApiKey = internalApiKey && bearer === internalApiKey

      if (!hasValidApiKey) {
        const { userId } = await auth()
        if (!userId) {
          return NextResponse.json(
            { error: 'Authentication required' },
            { status: 401 }
          )
        }
      }
    } else {
      await auth.protect()
    }
  }
})

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    // Also skip 3D model/scene files so they are always served as static assets without auth
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|glb|gltf|fbx|obj|mtl|ply|bin|hdr|exr)).*)',
    // Always run for API routes
    '/(api|trpc)(.*)',
  ],
}
