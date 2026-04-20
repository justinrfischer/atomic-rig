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

export async function fetchSentryIssues(
  period: SentryPeriod,
  authToken: string,
  org: string,
  project: string
): Promise<SentryData> {
  // Use the project-scoped endpoint — org+project slugs go in the path, avoiding
  // the numeric-ID requirement of the ?project= query param on the org endpoint.
  const url = `${SENTRY_BASE}/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/issues/?query=is:unresolved&statsPeriod=${period}&limit=100&sort=date`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${authToken}` },
    next: { revalidate: 300 },
  })

  if (!res.ok) {
    throw new Error(`Sentry API error: ${res.status} ${res.statusText}`)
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
