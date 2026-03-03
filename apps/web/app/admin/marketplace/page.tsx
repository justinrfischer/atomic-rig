/**
 * Admin — Marketplace Moderation Page
 *
 * Lists pending marketplace listings for review and a second tab for pending reports.
 * Access: admins only (publicMetadata.role === 'admin').
 */

import { redirect } from 'next/navigation'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import { clerkClient } from '@clerk/nextjs/server'
import AdminModerationClient from './AdminModerationClient'
import type { AdminListingRow } from '@/lib/types/marketplace'

export const metadata = {
  title: 'Admin — Marketplace Moderation',
}

async function fetchPendingListings(): Promise<AdminListingRow[]> {
  const supabase = getSupabaseAdmin()

  const { data, error } = await supabase
    .from('marketplace_items')
    .select(
      `id, title, creator_id, item_type, price_usd,
       preview_images, platform_stats, source, status, created_at`
    )
    .eq('status', 'pending')
    .order('created_at', { ascending: true })

  if (error || !data) return []

  // Enrich creator info from Clerk
  const creatorIds = [...new Set((data as any[]).map((r: any) => r.creator_id as string))]
  const creatorMap: Record<string, { name: string; email: string }> = {}

  try {
    const client = await clerkClient()
    await Promise.all(
    creatorIds.map(async (id: string) => {
        try {
          const user = await client.users.getUser(id)
          creatorMap[id] = {
            name: user.fullName ?? user.username ?? 'Unknown',
            email: user.emailAddresses[0]?.emailAddress ?? '',
          }
        } catch {
          creatorMap[id] = { name: 'Unknown', email: '' }
        }
      })
    )
  } catch { /* non-fatal */ }

  // Get report counts for each listing
  const { data: reportCounts } = await supabase
    .from('marketplace_reports')
    .select('listing_id')
    .in('listing_id', (data as any[]).map((r: any) => r.id as string))
    .eq('status', 'pending')

  const reportCountMap: Record<string, number> = {}
  for (const row of (reportCounts ?? []) as any[]) {
    reportCountMap[row.listing_id as string] = (reportCountMap[row.listing_id as string] ?? 0) + 1
  }

  return data.map((r: any): AdminListingRow => ({
    id: r.id,
    title: r.title,
    creatorId: r.creator_id,
    creatorName: creatorMap[r.creator_id]?.name,
    creatorEmail: creatorMap[r.creator_id]?.email,
    itemType: r.item_type,
    priceUsd: Number(r.price_usd),
    previewImages: r.preview_images ?? [],
    platformStats: r.platform_stats ?? undefined,
    source: r.source ?? 'hand-crafted',
    status: r.status,
    createdAt: r.created_at,
    reportCount: reportCountMap[r.id] ?? 0,
  }))
}

interface PendingReport {
  id: string
  listingId: string
  listingTitle: string
  reporterId: string
  reason: string
  details?: string
  createdAt: string
}

async function fetchPendingReports(): Promise<PendingReport[]> {
  const supabase = getSupabaseAdmin()

  const { data, error } = await supabase
    .from('marketplace_reports')
    .select(
      `id, listing_id, reporter_id, reason, details, created_at,
       marketplace_items (title)`
    )
    .eq('status', 'pending')
    .order('created_at', { ascending: true })

  if (error || !data) return []

  return data.map((r: any) => ({
    id: r.id,
    listingId: r.listing_id,
    listingTitle: r.marketplace_items?.title ?? 'Unknown listing',
    reporterId: r.reporter_id,
    reason: r.reason,
    details: r.details ?? undefined,
    createdAt: r.created_at,
  }))
}

export default async function AdminMarketplacePage() {
  // Admin gate — will 401/403 for non-admins
  const authResult = await requireAdminAuth()
  if (authResult instanceof Response) {
    redirect('/')
  }

  const [pendingListings, pendingReports] = await Promise.all([
    fetchPendingListings(),
    fetchPendingReports(),
  ])

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
          <span className="text-sm font-semibold text-slate-800">Admin</span>
          <span className="text-slate-300">›</span>
          <span className="text-sm text-slate-600">Marketplace Moderation</span>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <AdminModerationClient
          initialPendingListings={pendingListings}
          initialPendingReports={pendingReports}
        />
      </main>
    </div>
  )
}
