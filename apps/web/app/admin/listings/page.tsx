import { auth } from '@clerk/nextjs/server'
import { clerkClient } from '@clerk/nextjs/server'
import { redirect } from 'next/navigation'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import AdminListingsClient from './AdminListingsClient'

export const metadata = {
  title: 'Admin — Review Listings',
}

async function requireAdmin() {
  const { userId } = await auth()
  if (!userId) redirect('/')

  const client = await clerkClient()
  const user = await client.users.getUser(userId)
  if (user.publicMetadata?.role !== 'admin') redirect('/')
}

async function fetchPendingListings() {
  const supabase = getSupabaseAdmin()
  const { data } = await supabase
    .from('marketplace_items')
    .select(`
      id, item_type, creator_id, title, description,
      price_usd, preview_images, tags, source,
      platform_stats, compatible_platforms,
      status, created_at
    `)
    .eq('status', 'pending')
    .order('created_at', { ascending: true })
    .limit(100)

  return data ?? []
}

async function fetchRecentModerated() {
  const supabase = getSupabaseAdmin()
  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
  const { data } = await supabase
    .from('marketplace_items')
    .select(`id, item_type, creator_id, title, price_usd, status, updated_at`)
    .in('status', ['active', 'rejected'])
    .gte('updated_at', threeDaysAgo)
    .order('updated_at', { ascending: false })
    .limit(20)

  return data ?? []
}

export default async function AdminListingsPage() {
  await requireAdmin()
  const [pending, recent] = await Promise.all([
    fetchPendingListings(),
    fetchRecentModerated(),
  ])

  return <AdminListingsClient pending={pending} recent={recent} />
}
