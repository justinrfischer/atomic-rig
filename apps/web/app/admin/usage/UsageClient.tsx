'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import type { UsageData } from './page'
import type { DayEntry } from '@/lib/adminUsageData'

type Period = '7' | '30'

function fmtDate(iso: string) {
  const d = new Date(iso + 'T12:00:00')
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

interface MetricChartProps {
  title: string
  series: DayEntry[]
  color: string
  period: Period
}

function MetricChart({ title, series, color, period }: MetricChartProps) {
  const slice = period === '7' ? series.slice(-7) : series
  const total = slice.reduce((s, e) => s + e.count, 0)
  const label = period === '7' ? 'last 7 days' : 'last 30 days'

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6">
      <div className="flex items-baseline justify-between mb-4">
        <h2 className="font-black text-slate-900 text-lg">{title}</h2>
        <span className="text-slate-500 text-sm">
          <span className="font-bold text-slate-900">{total}</span> new in the {label}
        </span>
      </div>
      <ResponsiveContainer width="100%" height={180}>
        <LineChart data={slice} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            tickLine={false}
            axisLine={false}
            tickFormatter={fmtDate}
            interval={period === '7' ? 0 : 4}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
            // Recharts v3 Tooltip types use complex intersection types; `any` is required here
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            labelFormatter={(label: any) => fmtDate(String(label))}
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            formatter={(value: any) => [value, 'count']}
          />
          <Line
            type="monotone"
            dataKey="count"
            stroke={color}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export default function UsageClient({ data }: { data: UsageData }) {
  const [period, setPeriod] = useState<Period>('30')

  const btnBase = 'px-3 py-1 rounded-lg text-sm font-semibold transition-colors'
  const active = 'bg-slate-900 text-white'
  const inactive = 'bg-white text-slate-600 border border-slate-200 hover:border-slate-400'

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-sm border-b border-slate-200/60 flex items-center justify-between px-6 h-14">
        <Link href="/admin" className="text-slate-800 font-bold text-base hover:text-blue-600 transition-colors">
          ← Admin
        </Link>
        <div className="flex gap-2">
          <button className={`${btnBase} ${period === '7' ? active : inactive}`} onClick={() => setPeriod('7')}>
            7 days
          </button>
          <button className={`${btnBase} ${period === '30' ? active : inactive}`} onClick={() => setPeriod('30')}>
            30 days
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-10">
        <div className="mb-8">
          <h1 className="text-4xl font-black text-slate-900 mb-2">Usage</h1>
          <p className="text-slate-500">Daily activity across the platform.</p>
        </div>

        <div className="flex flex-col gap-6">
          <MetricChart title="Avatars Built" series={data.avatars} color="#3b82f6" period={period} />
          <MetricChart title="Collections Created" series={data.collections} color="#8b5cf6" period={period} />
          <MetricChart title="Bits Uploaded" series={data.bits} color="#10b981" period={period} />
        </div>
      </main>
    </div>
  )
}
