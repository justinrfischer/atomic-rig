/**
 * API Route: Creator Dashboard
 *
 * GET /api/marketplace/creator/dashboard
 *   — Returns summary stats and recent sales for the authenticated creator.
 */

import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import type { CreatorDashboard } from '@/lib/types/marketplace'

export async function GET() {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const supabase = getSupabaseAdmin()

    // Fetch creator account stats
    const { data: creator, error: creatorErr } = await supabase
      .from('creator_accounts')
      .select('total_sales, total_revenue, pending_payout')
      .eq('user_id', userId)
      .maybeSingle()

    if (creatorErr) {
      console.error('[creator/dashboard] creator_accounts error:', creatorErr)
    }

    // Active listing count
    const { count: activeListings } = await supabase
      .from('marketplace_items')
      .select('id', { count: 'exact', head: true })
      .eq('creator_id', userId)
      .eq('status', 'active')

    // Recent sales (last 30 days), grouped by calendar day
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

    const { data: recentPurchases, error: purchasesErr } = await supabase
      .from('marketplace_purchases')
      .select('purchased_at, price_paid, creator_payout')
      .eq('creator_id', userId)
      .eq('payment_status', 'completed')
      .gte('purchased_at', thirtyDaysAgo)
      .order('purchased_at', { ascending: true })

    if (purchasesErr) {
      console.error('[creator/dashboard] purchases error:', purchasesErr)
    }

    // Aggregate by date
    const dailyMap: Record<string, { count: number; revenue: number }> = {}
    for (const p of recentPurchases ?? []) {
      const day = p.purchased_at.slice(0, 10) // 'YYYY-MM-DD'
      if (!dailyMap[day]) dailyMap[day] = { count: 0, revenue: 0 }
      dailyMap[day].count++
      dailyMap[day].revenue += Number(p.creator_payout ?? 0)
    }

    const recentSales = Object.entries(dailyMap).map(([date, { count, revenue }]) => ({
      date,
      count,
      revenue: Math.round(revenue * 100) / 100,
    }))

    const dashboard: CreatorDashboard = {
      activeListings: activeListings ?? 0,
      totalSales: creator?.total_sales ?? 0,
      totalRevenue: Number(creator?.total_revenue ?? 0),
      pendingPayout: Number(creator?.pending_payout ?? 0),
      recentSales,
    }

    return NextResponse.json({ dashboard })
  } catch (error) {
    console.error('[creator/dashboard] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
