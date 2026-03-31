/**
 * Admin — Starter Bit Collections Editor
 *
 * Shows all bit collections saved by the admin account and lets them:
 *   • Toggle whether a collection is part of the starter content (is_starter)
 *   • Edit name, description, tags, is_public, display_order inline
 *
 * Access: admins only (publicMetadata.role === 'admin')
 */

import { redirect } from 'next/navigation'
import { clerkClient, auth } from '@clerk/nextjs/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import StarterCollectionsClient from './StarterCollectionsClient'

export const metadata = {
  title: 'Admin — Starter Bit Collections',
}

async function requireAdmin(): Promise<string> {
  const { userId } = await auth()
  if (!userId) redirect('/')

  const client = await clerkClient()
  const user = await client.users.getUser(userId)
  if (user.publicMetadata?.role !== 'admin') redirect('/')

  return userId
}

async function fetchAdminCollections(userId: string) {
  const supabase = getSupabaseAdmin()

  const { data, error } = await (supabase as any)
    .from('bit_collections')
    .select(
      `id, name, description, tags, thumbnail_url, root_bone,
       bit_count, is_public, is_approved, is_starter, display_order,
       created_at, updated_at`
    )
    .eq('user_id', userId)
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[admin/starter-collections] fetch error:', error)
    return []
  }
  return data ?? []
}

export default async function StarterCollectionsPage() {
  const userId = await requireAdmin()
  const collections = await fetchAdminCollections(userId)

  return <StarterCollectionsClient initialCollections={collections} />
}
