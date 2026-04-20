export type SentryPeriod = '24h' | '7d' | '30d'
export type SentryLevel = 'fatal' | 'error' | 'warning' | 'info'

export interface SentryIssue {
  id: string
  title: string
  culprit: string
  level: SentryLevel
  count: number       // all-time event count (Sentry count is lifetime, not period-scoped)
  userCount: number
  firstSeen: string   // ISO 8601
  lastSeen: string    // ISO 8601
  permalink: string
}

export interface SentryStats {
  total: number       // sum of all-time event counts across returned issues
  uniqueIssues: number
  totalUsers: number  // sum of userCount across issues
  fatal: number
  error: number
  warning: number
  info: number
}

export interface SentryData {
  issues: SentryIssue[]
  stats: SentryStats
  period: SentryPeriod
}

const SENTRY_BASE = 'https://sentry.io/api/0'

const PERIOD_HOURS: Record<SentryPeriod, number> = { '24h': 24, '7d': 168, '30d': 720 }

export async function fetchSentryIssues(
  period: SentryPeriod,
  authToken: string,
  org: string,
  project: string
): Promise<SentryData> {
  // Use start/end params — universally supported by both org and project endpoints,
  // avoids the limited statsPeriod enum on the project-scoped endpoint.
  const end = new Date()
  const start = new Date(end.getTime() - PERIOD_HOURS[period] * 60 * 60 * 1000)
  const params = new URLSearchParams({
    query: 'is:unresolved',
    start: start.toISOString(),
    end: end.toISOString(),
    limit: '100',
    sort: 'date',
  })
  const url = `${SENTRY_BASE}/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/issues/?${params}`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${authToken}` },
    next: { revalidate: 300 },
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Sentry API error: ${res.status} ${res.statusText} — ${body}`)
  }

  // Sentry returns an array at the top level
  const raw: Array<{
    id: string
    title: string
    culprit: string
    level: string
    count: string  // Sentry returns event count as a string
    userCount: number
    firstSeen: string
    lastSeen: string
    permalink: string
  }> = await res.json()

  const issues: SentryIssue[] = raw.map((item) => ({
    id: item.id,
    title: item.title,
    culprit: item.culprit ?? '',
    level: (item.level as SentryLevel) ?? 'error',
    count: parseInt(item.count, 10) || 0,
    userCount: item.userCount ?? 0,
    firstSeen: item.firstSeen,
    lastSeen: item.lastSeen,
    permalink: item.permalink,
  }))

  const stats: SentryStats = {
    total: issues.reduce((s, i) => s + i.count, 0),
    uniqueIssues: issues.length,
    totalUsers: issues.reduce((s, i) => s + i.userCount, 0),
    fatal: issues.filter((i) => i.level === 'fatal').reduce((s, i) => s + i.count, 0),
    error: issues.filter((i) => i.level === 'error').reduce((s, i) => s + i.count, 0),
    warning: issues.filter((i) => i.level === 'warning').reduce((s, i) => s + i.count, 0),
    info: issues.filter((i) => i.level === 'info').reduce((s, i) => s + i.count, 0),
  }

  return { issues, stats, period }
}
