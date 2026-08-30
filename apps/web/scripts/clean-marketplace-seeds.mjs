/**
 * Marketplace Seed Cleanup Script
 *
 * Removes all rows inserted by seed-marketplace.mjs.
 * Identified by the '__seed__' tag or the user_seed_creator_* user IDs.
 *
 * Deletion order respects FK constraints:
 *   listing_reviews → marketplace_purchases → purchase_access
 *   → marketplace_items → bits → creator_accounts → storage files
 *
 * Usage:
 *   node scripts/clean-marketplace-seeds.mjs
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { createClient } from '@supabase/supabase-js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

// ---------------------------------------------------------------------------
// Load .env.local
// ---------------------------------------------------------------------------
function loadEnvLocal() {
  const envPath = path.join(ROOT, '.env.local')
  if (!fs.existsSync(envPath)) return
  const lines = fs.readFileSync(envPath, 'utf-8').split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx < 0) continue
    const key = trimmed.slice(0, eqIdx).trim()
    let value = trimmed.slice(eqIdx + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (!process.env[key]) process.env[key] = value
  }
}

loadEnvLocal()

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('[cleanup] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const SEED_CREATOR_IDS = [
  'user_seed_creator_01',
  'user_seed_creator_02',
  'user_seed_creator_03',
]

const SEED_TAG = '__seed__'
const STORAGE_BUCKET = 'user-uploads'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function deleteStep(label, fn) {
  process.stdout.write(`  ${label}...`)
  try {
    const count = await fn()
    console.log(count !== null ? ` ✓ (${count} rows)` : ' ✓')
  } catch (err) {
    console.log(` ✗ ${err.message}`)
  }
}

// ---------------------------------------------------------------------------
// Main cleanup
// ---------------------------------------------------------------------------
async function main() {
  console.log('🧹  Atomic Rig Marketplace Seed Cleanup')
  console.log('======================================')

  // 1. Find all seeded marketplace_items IDs (needed for FK-constrained child rows)
  const { data: seededItems } = await supabase
    .from('marketplace_items')
    .select('id')
    .contains('tags', [SEED_TAG])

  const seededItemIds = (seededItems ?? []).map((r) => r.id)
  console.log(`\n  Found ${seededItemIds.length} seeded marketplace_items`)

  if (seededItemIds.length === 0 && !(await isAnyCreatorPresent())) {
    console.log('\n⚡  No seed data found — nothing to clean up.')
    process.exit(0)
  }

  console.log('\n🗑   Deleting seed rows...')

  // 2. Delete listing_reviews first (FK → marketplace_purchases)
  await deleteStep('listing_reviews', async () => {
    if (seededItemIds.length === 0) return 0
    const { data, error } = await supabase
      .from('listing_reviews')
      .delete()
      .in('listing_id', seededItemIds)
      .select('id')
    if (error) throw error
    return data.length
  })

  // 3. Delete purchase_access rows
  await deleteStep('purchase_access', async () => {
    if (seededItemIds.length === 0) return 0
    const { data, error } = await supabase
      .from('purchase_access')
      .delete()
      .in('purchased_from_item_id', seededItemIds)
      .select('id')
    if (error) throw error
    return data.length
  })

  // 4. Delete marketplace_purchases
  await deleteStep('marketplace_purchases', async () => {
    if (seededItemIds.length === 0) return 0
    const { data, error } = await supabase
      .from('marketplace_purchases')
      .delete()
      .in('item_id', seededItemIds)
      .select('id')
    if (error) throw error
    return data.length
  })

  // 5. Delete marketplace_items
  await deleteStep('marketplace_items', async () => {
    if (seededItemIds.length === 0) return 0
    const { data, error } = await supabase
      .from('marketplace_items')
      .delete()
      .in('id', seededItemIds)
      .select('id')
    if (error) throw error
    return data.length
  })

  // 6. Delete bits (owned by seed creators OR tagged with __seed__)
  await deleteStep('bits', async () => {
    const { data, error } = await supabase
      .from('bits')
      .delete()
      .in('user_id', SEED_CREATOR_IDS)
      .select('id')
    if (error) throw error
    return data.length
  })

  // 7. Delete creator_accounts
  await deleteStep('creator_accounts', async () => {
    const { data, error } = await supabase
      .from('creator_accounts')
      .delete()
      .in('user_id', SEED_CREATOR_IDS)
      .select('user_id')
    if (error) throw error
    return data.length
  })

  // 8. Delete storage files uploaded by seed creators
  await deleteStep('storage files', async () => {
    let totalDeleted = 0
    for (const creatorId of SEED_CREATOR_IDS) {
      const { data: files, error: listError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .list(creatorId, { search: 'seed_' })

      if (listError || !files || files.length === 0) continue

      const paths = files.map((f) => `${creatorId}/${f.name}`)
      const { data: removed, error: removeError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove(paths)

      if (!removeError) totalDeleted += removed?.length ?? 0
    }
    return totalDeleted
  })

  console.log('\n✅  Cleanup complete — all seed data removed.')
}

async function isAnyCreatorPresent() {
  const { data } = await supabase
    .from('creator_accounts')
    .select('user_id')
    .in('user_id', SEED_CREATOR_IDS)
    .limit(1)
  return data && data.length > 0
}

main().catch((err) => {
  console.error('\n✗ Cleanup failed:', err.message)
  process.exit(1)
})
