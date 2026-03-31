/**
 * Admin — Starter Avatars Editor
 *
 * Shows all avatars saved by the admin account and lets them:
 *   • Toggle whether an avatar is part of the starter content (is_starter)
 *   • Edit name, description, is_public, display_order inline
 *
 * Access: admins only (publicMetadata.role === 'admin')
 */

import { redirect } from 'next/navigation'
import { clerkClient, auth } from '@clerk/nextjs/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import StarterAvatarsClient from './StarterAvatarsClient'

export const metadata = {
  title: 'Admin — Starter Avatars',
}

async function requireAdmin(): Promise<string> {
  const { userId } = await auth()
  if (!userId) redirect('/')

  const client = await clerkClient()
  const user = await client.users.getUser(userId)
  if (user.publicMetadata?.role !== 'admin') redirect('/')

  return userId
}

async function fetchAdminAvatars(userId: string) {
  const supabase = getSupabaseAdmin()

  const { data, error } = await (supabase as any)
    .from('avatars')
    .select(
      `id, name, description, thumbnail_url, is_public,
       is_starter, display_order, created_at, updated_at`
    )
    .eq('user_id', userId)
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[admin/starter-avatars] fetch error:', error)
    return []
  }
  return data ?? []
}

export default async function StarterAvatarsPage() {
  const userId = await requireAdmin()
  const avatars = await fetchAdminAvatars(userId)

  return <StarterAvatarsClient initialAvatars={avatars} />
}
