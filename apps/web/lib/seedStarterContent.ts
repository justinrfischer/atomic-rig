/**
 * Seed starter content (avatars + bit collections) for a new user.
 *
 * Copies all admin-curated starter items into the user's account.
 * Safe to call multiple times — both operations are idempotent:
 *   - Avatars: existence-checked by name before insert
 *   - Collections: upsert with ON CONFLICT (user_id, name) DO NOTHING
 *
 * Used by:
 *   - /api/webhooks/clerk  (user.created — all new users)
 *   - /api/onboarding/claim (VIP trial claim — also seeds collections)
 */

import { createClient } from '@supabase/supabase-js'

export function getSupabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  )
}

type SupabaseAdmin = ReturnType<typeof getSupabaseAdmin>

export async function seedStarterContent(userId: string, supabase: SupabaseAdmin) {
  await Promise.all([
    seedStarterAvatars(userId, supabase),
    seedStarterCollections(userId, supabase),
  ])
  console.log(`[seedStarterContent] Seeded starter content for ${userId}`)
}

async function seedStarterAvatars(userId: string, supabase: SupabaseAdmin) {
  const { data: starters, error } = await (supabase as any)
    .from('avatars')
    .select('name, description, data, thumbnail_url')
    .eq('is_starter', true)
    .eq('is_public', true)
    .order('display_order', { ascending: true })

  if (error || !starters?.length) {
    if (error) console.error('[seedStarterContent] Failed to fetch starter avatars:', error)
    return
  }

  // Skip names the user already owns
  const names = starters.map((a: Record<string, unknown>) => a.name)
  const { data: existing } = await (supabase as any)
    .from('avatars')
    .select('name')
    .eq('user_id', userId)
    .in('name', names)

  const existingNames = new Set<string>((existing ?? []).map((r: { name: string }) => r.name))
  const rows = starters
    .filter((a: Record<string, unknown>) => !existingNames.has(a.name as string))
    .map((a: Record<string, unknown>) => ({
      user_id: userId,
      name: a.name,
      description: a.description,
      data: a.data,
      thumbnail_url: a.thumbnail_url,
      is_public: false,
    }))

  if (!rows.length) return

  const { error: insertError } = await (supabase as any).from('avatars').insert(rows)
  if (insertError) console.error('[seedStarterContent] Failed to insert starter avatars:', insertError)
}

async function seedStarterCollections(userId: string, supabase: SupabaseAdmin) {
  const { data: starters, error } = await (supabase as any)
    .from('bit_collections')
    .select('name, description, data, thumbnail_url, root_bone, tags, bit_count')
    .eq('is_starter', true)
    .order('display_order', { ascending: true })

  if (error || !starters?.length) {
    if (error) console.error('[seedStarterContent] Failed to fetch starter collections:', error)
    return
  }

  const rows = starters.map((c: Record<string, unknown>) => ({
    user_id: userId,
    name: c.name,
    description: c.description,
    data: c.data,
    thumbnail_url: c.thumbnail_url,
    root_bone: c.root_bone,
    tags: c.tags,
    bit_count: c.bit_count,
    is_public: false,
  }))

  const { error: insertError } = await (supabase as any)
    .from('bit_collections')
    .upsert(rows, { onConflict: 'user_id,name', ignoreDuplicates: true })

  if (insertError) console.error('[seedStarterContent] Failed to insert starter collections:', insertError)
}
