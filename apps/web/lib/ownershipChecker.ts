/**
 * Ownership Checker
 *
 * Server-side helpers for verifying that a user owns a marketplace listing
 * and is eligible to download a specific format.
 *
 * Tier resolution:
 *   Once the Pre-Phase subscription webhook (S.2–S.3) is complete, Clerk bakes
 *   `publicMetadata.tier` into JWT session claims.  Pass `sessionClaims` from
 *   `await auth()` into functions that need the tier; `getSessionTier()` will
 *   return the correct value without an extra Clerk API round-trip.
 *
 *   Until the Pre-Phase is done, `canDownloadGLB` will return `allowed: true`
 *   for any authenticated owner (no tier gate yet — a conservative default that
 *   avoids blocking users before subscription infra exists).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { getSessionTier, hasRequiredTier } from './auth'
import type { SubscriptionTier } from './types/marketplace'

// ---------------------------------------------------------------------------
// Ownership queries
// ---------------------------------------------------------------------------

/**
 * Returns the listing IDs that `userId` has successfully purchased.
 */
export async function getUserOwnedListingIds(
  userId: string,
  supabase: SupabaseClient
): Promise<string[]> {
  const { data, error } = await supabase
    .from('marketplace_purchases')
    .select('item_id')
    .eq('buyer_id', userId)
    .eq('payment_status', 'completed')

  if (error) {
    console.error('[ownershipChecker] Failed to query purchases:', error)
    return []
  }

  return (data ?? []).map((row: { item_id: string }) => row.item_id)
}

/**
 * Returns true if `userId` has a completed purchase for `listingId`.
 */
export async function userOwnsListing(
  userId: string,
  listingId: string,
  supabase: SupabaseClient
): Promise<boolean> {
  const { data, error } = await supabase
    .from('marketplace_purchases')
    .select('id')
    .eq('buyer_id', userId)
    .eq('item_id', listingId)
    .eq('payment_status', 'completed')
    .maybeSingle()

  if (error) {
    console.error('[ownershipChecker] Ownership check error:', error)
    return false
  }

  return data !== null
}

// ---------------------------------------------------------------------------
// Download eligibility
// ---------------------------------------------------------------------------

export interface DownloadEligibility {
  allowed: boolean
  /** Machine-readable reason; present when `allowed` is false */
  reason?: 'not_purchased' | 'tier_required' | 'format_unavailable'
  /** Human-readable message for display in the UI */
  message?: string
  /** The tier required to unlock (present when reason === 'tier_required') */
  requiredTier?: SubscriptionTier
}

/**
 * Check whether a user can download the VRChat GLB for a listing.
 *
 * Rules:
 *   1. User must own the listing (completed purchase).
 *   2. User's subscription tier must be at least 'pro' to unlock GLB downloads.
 *      (Until Pre-Phase is complete, tier defaults to 'free' and this gate is
 *       intentionally skipped — change `ENFORCE_TIER_GATE` to true once
 *       subscription infra is live and the UI shows an upgrade prompt.)
 *
 * @param userId        Clerk user ID
 * @param listingId     marketplace_items.id
 * @param sessionClaims From `const { sessionClaims } = await auth()`
 * @param supabase      Admin Supabase client
 * @param alreadyOwns   Skip the DB ownership query if the caller already
 *                      confirmed ownership (e.g. the purchase was just fetched).
 */
export async function canDownloadGLB(
  userId: string,
  listingId: string,
  sessionClaims: Record<string, unknown> | null,
  supabase: SupabaseClient,
  alreadyOwns?: boolean
): Promise<DownloadEligibility> {
  // 1. Ownership check
  const owned = alreadyOwns ?? await userOwnsListing(userId, listingId, supabase)
  if (!owned) {
    return {
      allowed: false,
      reason: 'not_purchased',
      message: 'You must purchase this listing before downloading.',
    }
  }

  // 2. Tier gate
  // TODO: Set to true once Pre-Phase subscription infrastructure is live.
  const ENFORCE_TIER_GATE = false

  if (ENFORCE_TIER_GATE && !hasRequiredTier(sessionClaims, 'pro')) {
    const tier = getSessionTier(sessionClaims)
    return {
      allowed: false,
      reason: 'tier_required',
      requiredTier: 'pro',
      message: `Upgrade to Pro to download GLB files. Your current tier: ${tier}.`,
    }
  }

  return { allowed: true }
}

/**
 * Check whether a user can download the Roblox R15 FBX for a listing.
 *
 * Dev tier required. R15 FBX export is a Phase 2 feature.
 */
export async function canDownloadR15FBX(
  userId: string,
  listingId: string,
  sessionClaims: Record<string, unknown> | null,
  supabase: SupabaseClient
): Promise<DownloadEligibility> {
  // R15 FBX export pipeline not yet built (Phase 2 deferred item)
  return {
    allowed: false,
    reason: 'format_unavailable',
    message: 'Roblox R15 FBX export is coming in Phase 2.',
  }
}

// ---------------------------------------------------------------------------
// Tier snapshot (for purchase recording)
// ---------------------------------------------------------------------------

/**
 * Returns the tier to snapshot when recording a purchase.
 * Call this server-side (inside the Stripe webhook or purchase API) to
 * capture the buyer's tier at the moment of purchase.
 */
export function getPurchaseTierSnapshot(
  sessionClaims: Record<string, unknown> | null
): SubscriptionTier {
  return getSessionTier(sessionClaims)
}
