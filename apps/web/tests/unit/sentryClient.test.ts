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
      expect.stringContaining('/projects/myorg/my-project/issues/'),
      expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
    )
  })

  it('includes start/end params in the URL for the requested period', async () => {
    const before = Date.now()
    await fetchSentryIssues('7d', 'test-token', 'myorg', 'my-project')
    const after = Date.now()
    const [[url]] = vi.mocked(fetch).mock.calls as [[string, unknown]][]
    const params = new URL(url).searchParams
    const start = new Date(params.get('start')!).getTime()
    const end = new Date(params.get('end')!).getTime()
    // 7d = 168 hours; allow 5s tolerance for test execution time
    expect(end - start).toBeGreaterThanOrEqual(168 * 60 * 60 * 1000 - 5000)
    expect(end - start).toBeLessThanOrEqual(168 * 60 * 60 * 1000 + 5000)
    expect(end).toBeGreaterThanOrEqual(before)
    expect(end).toBeLessThanOrEqual(after + 1000)
  })

  it('encodes org with special characters in the URL', async () => {
    await fetchSentryIssues('24h', 'test-token', 'my org/name', 'proj')
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.stringContaining('/projects/my%20org%2Fname/'),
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
      vi.fn().mockResolvedValue({ ok: false, status: 403, statusText: 'Forbidden', text: async () => '' })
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
