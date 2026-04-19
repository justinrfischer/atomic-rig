import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fetchSentryIssues } from '@/lib/sentryClient'

const MOCK_RAW = [
  {
    id: '1',
    title: 'TypeError: Cannot read properties of undefined',
    culprit: 'app/page.tsx in Component',
    level: 'error',
    count: '42',
    userCount: 5,
    firstSeen: '2026-04-18T00:00:00.000Z',
    lastSeen: '2026-04-18T23:00:00.000Z',
    permalink: 'https://robomill.sentry.io/issues/1/',
  },
  {
    id: '2',
    title: 'ReferenceError: x is not defined',
    culprit: 'lib/foo.ts in bar',
    level: 'fatal',
    count: '3',
    userCount: 2,
    firstSeen: '2026-04-18T10:00:00.000Z',
    lastSeen: '2026-04-18T20:00:00.000Z',
    permalink: 'https://robomill.sentry.io/issues/2/',
  },
]

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => MOCK_RAW,
    })
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchSentryIssues', () => {
  it('calls the correct Sentry API URL', async () => {
    await fetchSentryIssues('24h', 'test-token', 'myorg', 'my-project')
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.stringContaining('/organizations/myorg/issues/'),
      expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
    )
  })

  it('includes statsPeriod in the URL', async () => {
    await fetchSentryIssues('7d', 'test-token', 'myorg', 'my-project')
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.stringContaining('statsPeriod=7d'),
      expect.anything()
    )
  })

  it('encodes org with special characters in the URL', async () => {
    await fetchSentryIssues('24h', 'test-token', 'my org/name', 'proj')
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.stringContaining('/organizations/my%20org%2Fname/issues/'),
      expect.anything()
    )
  })

  it('normalises count from string to number', async () => {
    const data = await fetchSentryIssues('24h', 'tok', 'org', 'proj')
    expect(data.issues[0].count).toBe(42)
  })

  it('computes aggregate stats correctly', async () => {
    const data = await fetchSentryIssues('24h', 'tok', 'org', 'proj')
    expect(data.stats.total).toBe(45)      // 42 + 3
    expect(data.stats.uniqueIssues).toBe(2)
    expect(data.stats.totalUsers).toBe(7)  // 5 + 2
    expect(data.stats.error).toBe(42)
    expect(data.stats.fatal).toBe(3)
    expect(data.stats.warning).toBe(0)
    expect(data.stats.info).toBe(0)
  })

  it('throws on non-200 response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 403, statusText: 'Forbidden' })
    )
    await expect(fetchSentryIssues('24h', 'bad-token', 'org', 'proj')).rejects.toThrow(
      'Sentry API error: 403'
    )
  })

  it('passes period through to returned data', async () => {
    const data = await fetchSentryIssues('30d', 'tok', 'org', 'proj')
    expect(data.period).toBe('30d')
  })
})
