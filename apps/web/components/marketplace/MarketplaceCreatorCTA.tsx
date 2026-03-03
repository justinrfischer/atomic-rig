'use client'

import Link from 'next/link'
import { useCreatorStatus } from '@/lib/hooks/useCreatorStatus'

/**
 * variant="sidebar" — shown in the filters sidebar (default)
 * variant="header"  — compact pill button shown in the sticky header
 */
export default function MarketplaceCreatorCTA({ variant = 'sidebar' }: { variant?: 'sidebar' | 'header' }) {
  const { isCreator, loading } = useCreatorStatus()

  if (loading) return null

  if (variant === 'header') {
    if (isCreator) {
      return (
        <Link
          href="/creator/dashboard"
          className="hidden sm:flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
          Creator Dashboard
        </Link>
      )
    }
    return (
      <Link
        href="/creator/onboard"
        className="hidden sm:flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
      >
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        Sell on Marketplace
      </Link>
    )
  }

  // sidebar variant
  if (isCreator) {
    return (
      <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-2xl border border-blue-200 p-5">
        <p className="text-xs font-bold text-blue-800 mb-1">Creator Dashboard</p>
        <p className="text-xs text-blue-700 mb-3 leading-relaxed">View sales, manage listings, and track your earnings.</p>
        <Link
          href="/creator/dashboard"
          className="block text-center px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
        >
          Go to Dashboard
        </Link>
      </div>
    )
  }

  return (
    <div className="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-2xl border border-emerald-200 p-5">
      <p className="text-xs font-bold text-emerald-800 mb-1">Want to sell?</p>
      <p className="text-xs text-emerald-700 mb-3 leading-relaxed">You keep 70% of every sale — paid out at the end of each month.</p>
      <Link
        href="/creator/onboard"
        className="block text-center px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
      >
        Start Selling
      </Link>
    </div>
  )
}
