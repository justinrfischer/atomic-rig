import { describe, it, expect } from 'vitest'
import { buildDailySeries } from '@/lib/adminUsageData'

describe('buildDailySeries', () => {
  it('returns N entries — one per day', () => {
    const series = buildDailySeries([], 7)
    expect(series).toHaveLength(7)
  })

  it('most recent entry is today', () => {
    const today = new Date().toISOString().substring(0, 10)
    const series = buildDailySeries([], 7)
    expect(series[series.length - 1].date).toBe(today)
  })

  it('oldest entry is N-1 days ago', () => {
    const d = new Date()
    d.setDate(d.getDate() - 6)
    const expected = d.toISOString().substring(0, 10)
    const series = buildDailySeries([], 7)
    expect(series[0].date).toBe(expected)
  })

  it('all counts are zero when no timestamps given', () => {
    const series = buildDailySeries([], 7)
    expect(series.every((s) => s.count === 0)).toBe(true)
  })

  it('counts timestamps that fall on a given day', () => {
    const today = new Date().toISOString().substring(0, 10)
    const timestamps = [
      `${today}T09:00:00.000Z`,
      `${today}T14:30:00.000Z`,
    ]
    const series = buildDailySeries(timestamps, 7)
    const todayEntry = series.find((s) => s.date === today)
    expect(todayEntry?.count).toBe(2)
  })

  it('ignores timestamps outside the window', () => {
    const old = new Date()
    old.setDate(old.getDate() - 100)
    const timestamps = [old.toISOString()]
    const series = buildDailySeries(timestamps, 7)
    expect(series.every((s) => s.count === 0)).toBe(true)
  })

  it('series is sorted ascending by date', () => {
    const series = buildDailySeries([], 30)
    for (let i = 1; i < series.length; i++) {
      expect(series[i].date > series[i - 1].date).toBe(true)
    }
  })
})
