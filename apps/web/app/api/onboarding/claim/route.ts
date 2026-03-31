/**
 * API Route: VIP Onboarding Claim
 *
 * POST /api/onboarding/claim
 *
 * Grants a 30-day Pro trial and 5 Image-to-3D credits to a new VIP user,
 * then seeds starter Bit Collections and avatars into their account so they
 * have something to build on immediately.
 *
 * Idempotent — returns 409 if the user has already claimed.
 *
 * Success 200: { success: true, creditsGranted: 25, trialDays: 30 }
 * 401: not signed in
 * 409: { alreadyClaimed: true }
 */

import { auth, clerkClient } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'
import { getSupabaseAdminAny } from '@/lib/supabase'

const TRIAL_CREDITS = 5
const TRIAL_DAYS = 30

export async function POST() {
  const { userId } = await auth()

  if (!userId) {
    return NextResponse.json(
      { success: false, error: 'Authentication required' },
      { status: 401 }
    )
  }

  // Check idempotency — don't double-grant
  const client = await clerkClient()
  const user = await client.users.getUser(userId)
  if (user.publicMetadata?.vip_claimed === true) {
    return NextResponse.json({ alreadyClaimed: true }, { status: 409 })
  }

  // Grant Image-to-3D credits via Supabase RPC (same as Stripe webhook)
  const supabase = getSupabaseAdminAny()
  const { error: creditError } = await supabase.rpc('add_purchased_credits' as any, {
    p_user_id: userId,
    p_credits: TRIAL_CREDITS,
  })

  if (creditError) {
    console.error('[onboarding/claim] Failed to grant credits:', creditError)
    return NextResponse.json(
      { success: false, error: 'Failed to grant credits' },
      { status: 500 }
    )
  }

  // Set Pro trial in Clerk metadata
  const trialExpiresAt = new Date(Date.now() + TRIAL_DAYS * 86_400_000).toISOString()
  await client.users.updateUserMetadata(userId, {
    publicMetadata: {
      tier: 'pro',
      pro_trial_expires_at: trialExpiresAt,
      vip_claimed: true,
    },
  })

  console.log(
    `[onboarding/claim] VIP claim fulfilled for ${userId}: +${TRIAL_CREDITS} credits, Pro trial until ${trialExpiresAt}`
  )

  // Seed starter Bit Collections and avatars — fire-and-forget, non-blocking
  seedStarterContent(userId, supabase).catch(err =>
    console.error('[onboarding/claim] Starter seeding failed (non-fatal):', err)
  )

  return NextResponse.json({
    success: true,
    creditsGranted: TRIAL_CREDITS,
    trialDays: TRIAL_DAYS,
  })
}

// ---------------------------------------------------------------------------
// Starter content seeding
// ---------------------------------------------------------------------------
// Copies all starter Bit Collections and avatars into the new user's account.
// Skips any item whose name conflicts with something the user already owns
// (ON CONFLICT DO NOTHING for collections; existence check for avatars).
// ---------------------------------------------------------------------------
async function seedStarterContent(
  userId: string,
  supabase: ReturnType<typeof getSupabaseAdminAny>
) {
  await Promise.all([
    seedStarterCollections(userId, supabase),
    seedStarterAvatars(userId, supabase),
  ])
  console.log(`[onboarding/claim] Starter content seeded for ${userId}`)
}

async function seedStarterCollections(
  userId: string,
  supabase: ReturnType<typeof getSupabaseAdminAny>
) {
  const { data: starters, error } = await (supabase as any)
    .from('bit_collections')
    .select('name, description, data, thumbnail_url, root_bone, tags, bit_count')
    .eq('is_starter', true)
    .eq('is_approved', true)
    .order('display_order', { ascending: true })

  if (error || !starters?.length) {
    if (error) console.error('[onboarding/claim] Failed to fetch starter collections:', error)
    return
  }

  // Insert copies owned by the new user; skip name conflicts silently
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

  if (insertError) {
    console.error('[onboarding/claim] Failed to insert starter collections:', insertError)
  }
}

async function seedStarterAvatars(
  userId: string,
  supabase: ReturnType<typeof getSupabaseAdminAny>
) {
  const { data: starters, error } = await (supabase as any)
    .from('avatars')
    .select('name, description, data, thumbnail_url')
    .eq('is_starter', true)
    .eq('is_public', true)
    .order('display_order', { ascending: true })

  if (error || !starters?.length) {
    if (error) console.error('[onboarding/claim] Failed to fetch starter avatars:', error)
    return
  }

  // Check which names the user already owns to avoid duplicates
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

  const { error: insertError } = await (supabase as any)
    .from('avatars')
    .insert(rows)

  if (insertError) {
    console.error('[onboarding/claim] Failed to insert starter avatars:', insertError)
  }
}
