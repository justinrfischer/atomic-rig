export type DayEntry = { date: string; count: number }

/**
 * Aggregates an array of ISO timestamp strings into a daily count series
 * covering the last `days` calendar days (inclusive of today), zero-filling
 * days with no events. Returns entries sorted ascending by date.
 *
 * Note: all dates are UTC calendar dates (YYYY-MM-DD). "Today" is today in UTC,
 * not in the server's local timezone.
 */
export function buildDailySeries(timestamps: string[], days: number): DayEntry[] {
  // Build a count map keyed by YYYY-MM-DD
  const map = new Map<string, number>()
  for (const ts of timestamps) {
    const key = ts.substring(0, 10)
    map.set(key, (map.get(key) ?? 0) + 1)
  }

  // Generate the window of days ending today
  const series: DayEntry[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const key = d.toISOString().substring(0, 10)
    series.push({ date: key, count: map.get(key) ?? 0 })
  }
  return series
}
