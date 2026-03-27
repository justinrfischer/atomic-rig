/**
 * Cloud Save Sync
 *
 * Upserts the serialized avatar to the Supabase-backed REST API so that
 * MCP tools and future cloud features can access it.
 *
 * Only fires when NEXT_PUBLIC_ENABLE_CLOUD_SAVE=true (dev / opt-in).
 * Uses the avatar's local UUID as the DB primary key so repeated saves
 * are idempotent — no duplicate rows.
 *
 * Errors are intentionally swallowed after logging: localStorage save
 * has already succeeded at this point, so a failed cloud sync should
 * not surface as an error to the user.
 */

import type { Avatar } from './avatarSchema'

export async function syncAvatarToCloud(avatar: Avatar): Promise<void> {
  if (process.env.NEXT_PUBLIC_ENABLE_CLOUD_SAVE !== 'true') return

  try {
    await fetch('/api/avatars', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: avatar.avatarId,
        name: avatar.name,
        data: avatar,
        thumbnail_url: avatar.metadata?.thumbnail ?? null,
      }),
    })
  } catch (err) {
    // Non-fatal: localStorage save already succeeded
    console.warn('[cloudSync] Failed to sync avatar to cloud:', err)
  }
}
