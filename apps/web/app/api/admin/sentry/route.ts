import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { fetchSentryIssues } from '@/lib/sentryClient'
import type { SentryPeriod } from '@/lib/sentryClient'

const VALID_PERIODS: SentryPeriod[] = ['24h', '7d', '30d']

export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth instanceof NextResponse) return auth

  const raw = req.nextUrl.searchParams.get('period') ?? '24h'
  const period: SentryPeriod = (VALID_PERIODS.includes(raw as SentryPeriod) ? raw : '24h') as SentryPeriod

  const authToken = process.env.SENTRY_AUTH_TOKEN
  const org = process.env.SENTRY_ORG ?? 'robomill'
  const project = process.env.SENTRY_PROJECT ?? 'javascript-nextjs'

  if (!authToken) {
    return NextResponse.json(
      { error: 'SENTRY_AUTH_TOKEN is not configured' },
      { status: 503 }
    )
  }

  try {
    const data = await fetchSentryIssues(period, authToken, org, project)
    return NextResponse.json(data)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
