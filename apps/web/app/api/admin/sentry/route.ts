/**
 * GET /api/admin/sentry
 *
 * Returns Sentry issues and aggregate stats for the given period.
 * Admin only. Requires SENTRY_AUTH_TOKEN, SENTRY_ORG, and SENTRY_PROJECT env vars.
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { fetchSentryIssues } from '@/lib/sentryClient'
import type { SentryPeriod } from '@/lib/sentryClient'

const VALID_PERIODS: SentryPeriod[] = ['24h', '7d', '30d']

export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth instanceof NextResponse) return auth

  const raw = req.nextUrl.searchParams.get('period') ?? '24h'
  const period: SentryPeriod = VALID_PERIODS.includes(raw as SentryPeriod)
    ? (raw as SentryPeriod)
    : '24h'

  const authToken = process.env.SENTRY_AUTH_TOKEN
  const org = process.env.SENTRY_ORG
  const project = process.env.SENTRY_PROJECT

  if (!authToken || !org || !project) {
    const missing = ['SENTRY_AUTH_TOKEN', 'SENTRY_ORG', 'SENTRY_PROJECT']
      .filter((k) => !process.env[k])
      .join(', ')
    return NextResponse.json(
      { error: `Missing required Sentry configuration: ${missing}` },
      { status: 503 }
    )
  }

  try {
    const data = await fetchSentryIssues(period, authToken, org, project)
    return NextResponse.json(data)
  } catch (err) {
    console.error('[admin/sentry] fetchSentryIssues failed:', err)
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
