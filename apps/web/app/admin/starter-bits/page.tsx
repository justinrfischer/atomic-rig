/**
 * Admin — Starter Bits Editor
 *
 * Shows all bits uploaded by the admin account and lets them:
 *   • Toggle whether a bit is part of the "starter set" (is_starter)
 *   • Edit name, description, category, tags, is_public, display_order inline
 *
 * Access: admins only (publicMetadata.role === 'admin')
 */

import { redirect } from 'next/navigation'
import { clerkClient, auth } from '@clerk/nextjs/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import StarterBitsClient from './StarterBitsClient'

export const metadata = {
  title: 'Admin — Starter Bits',
}

async function requireAdmin(): Promise<string> {
  const { userId } = await auth()
  if (!userId) redirect('/')

  const client = await clerkClient()
  const user = await client.users.getUser(userId)
  if (user.publicMetadata?.role !== 'admin') redirect('/')

  return userId
}

async function fetchAdminBits(userId: string) {
  const supabase = getSupabaseAdmin()

  const { data, error } = await (supabase as any)
    .from('bits')
    .select(
      `id, name, description, category, tags, thumbnail_path,
       is_public, is_approved, is_starter, display_order,
       vertex_count, upload_date`
    )
    .eq('user_id', userId)
    .order('display_order', { ascending: true })
    .order('upload_date', { ascending: false })

  if (error) {
    console.error('[admin/starter-bits] fetch error:', error)
    return []
  }
  return data ?? []
}

export default async function StarterBitsPage() {
  const userId = await requireAdmin()
  const bits = await fetchAdminBits(userId)

  return <StarterBitsClient initialBits={bits} />
}
