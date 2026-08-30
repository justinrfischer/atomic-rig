/**
 * Marketplace Seed Script
 *
 * Uploads real GLB assets from the directory named by the MARKETPLACE_ASSETS_DIR
 * environment variable into Supabase Storage, then creates realistic seed rows across:
 *   - creator_accounts  (3 fictional creators)
 *   - bits              (one row per GLB)
 *   - marketplace_items (10 active, 3 pending, 2 rejected)
 *   - marketplace_purchases (4 sample purchases)
 *   - listing_reviews   (2 sample reviews)
 *
 * All seed rows are tagged with '__seed__' so clean-marketplace-seeds.mjs
 * can remove them precisely.
 *
 * Usage:
 *   node scripts/seed-marketplace.mjs           # seed
 *   FORCE_RESEED=1 node scripts/seed-marketplace.mjs  # re-seed even if data exists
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
  if (!fs.existsSync(envPath)) {
    console.warn('[seed] No .env.local found — falling back to process.env')
    return
  }
  const lines = fs.readFileSync(envPath, 'utf-8').split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx < 0) continue
    const key = trimmed.slice(0, eqIdx).trim()
    let value = trimmed.slice(eqIdx + 1).trim()
    // Strip surrounding quotes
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
  console.error('[seed] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const ASSETS_DIR = process.env.MARKETPLACE_ASSETS_DIR
if (!ASSETS_DIR) {
  console.error('MARKETPLACE_ASSETS_DIR is not set — point it at a directory of GLB assets to seed.')
  process.exit(1)
}
const SEED_TAG = '__seed__'
const STORAGE_BUCKET = 'user-uploads'

// Fake Clerk-style user IDs for seed creators
const CREATORS = [
  {
    user_id: 'user_seed_creator_01',
    display_name: 'RoboForge Studios',
    bio: 'High-quality mechanical bits for serious avatar builders. VRChat PC & Quest specialists.',
    avatar_url: null,
    is_verified: true,
    creator_tier: 'premium',
    terms_accepted: true,
    payout_enabled: true,
    commission_rate: 25.0,
    total_sales: 42,
    total_revenue: 310.50,
  },
  {
    user_id: 'user_seed_creator_02',
    display_name: 'MechArts',
    bio: 'From concept to polygon — industrial-themed avatar parts at great prices.',
    avatar_url: null,
    is_verified: false,
    creator_tier: 'standard',
    terms_accepted: true,
    payout_enabled: false,
    commission_rate: 30.0,
    total_sales: 8,
    total_revenue: 62.00,
  },
  {
    user_id: 'user_seed_creator_03',
    display_name: 'PixelSculpt',
    bio: 'Accessible parts for everyone. Many free options, always optimised for Quest.',
    avatar_url: null,
    is_verified: false,
    creator_tier: 'standard',
    terms_accepted: true,
    payout_enabled: false,
    commission_rate: 30.0,
    total_sales: 3,
    total_revenue: 8.97,
  },
]

// Map each GLB → metadata for the bits table
const GLB_DEFS = [
  {
    file: 'mechanical_00001.glb',
    name: 'Mech Drone Head V1',
    category: 'heads',
    owner: 'user_seed_creator_01',
    tags: [SEED_TAG, 'mech', 'drone', 'head', 'robot', 'vrchat'],
    triCount: 18400,
    boneCount: 12,
  },
  {
    file: 'mechanical_00002.glb',
    name: 'Industrial Skull Helm',
    category: 'heads',
    owner: 'user_seed_creator_02',
    tags: [SEED_TAG, 'skull', 'industrial', 'head', 'grunge'],
    triCount: 24600,
    boneCount: 8,
  },
  {
    file: 'mechanical_00003.glb',
    name: 'Grid Chest Plate',
    category: 'torsos',
    owner: 'user_seed_creator_01',
    tags: [SEED_TAG, 'chest', 'plate', 'grid', 'mech', 'torso'],
    triCount: 31200,
    boneCount: 20,
  },
  {
    file: 'mechanical_00004.glb',
    name: 'Plated Core Torso',
    category: 'torsos',
    owner: 'user_seed_creator_02',
    tags: [SEED_TAG, 'plated', 'core', 'torso', 'armor'],
    triCount: 28800,
    boneCount: 22,
  },
  {
    file: 'mechanical_00005.glb',
    name: 'Hydraulic Left Arm',
    category: 'arms',
    owner: 'user_seed_creator_01',
    tags: [SEED_TAG, 'hydraulic', 'arm', 'left', 'mech'],
    triCount: 16900,
    boneCount: 14,
  },
  {
    file: 'mechanical_00006.glb',
    name: 'Rivet Sleeve Arm',
    category: 'arms',
    owner: 'user_seed_creator_03',
    tags: [SEED_TAG, 'rivet', 'sleeve', 'arm', 'industrial'],
    triCount: 14200,
    boneCount: 12,
  },
  {
    file: 'mechanical_00007.glb',
    name: 'Piston Leg Brace',
    category: 'legs',
    owner: 'user_seed_creator_02',
    tags: [SEED_TAG, 'piston', 'leg', 'brace', 'mech', 'hydraulic'],
    triCount: 19700,
    boneCount: 16,
  },
  {
    file: 'mechanical_00008.glb',
    name: 'Mech Back Panel',
    category: 'torsos',
    owner: 'user_seed_creator_01',
    tags: [SEED_TAG, 'back', 'panel', 'mech', 'accessory'],
    triCount: 9800,
    boneCount: 6,
  },
  {
    file: 'cone.glb',
    name: 'Cone Spike Detail',
    category: 'details',
    owner: 'user_seed_creator_01',
    tags: [SEED_TAG, 'cone', 'spike', 'detail', 'primitive'],
    triCount: 480,
    boneCount: 1,
  },
  {
    file: 'cube.glb',
    name: 'Square Armour Pad',
    category: 'details',
    owner: 'user_seed_creator_02',
    tags: [SEED_TAG, 'cube', 'pad', 'armor', 'detail', 'primitive'],
    triCount: 12,
    boneCount: 1,
  },
  {
    file: 'cylinder.glb',
    name: 'Barrel Extension',
    category: 'details',
    owner: 'user_seed_creator_01',
    tags: [SEED_TAG, 'barrel', 'cylinder', 'extension', 'detail'],
    triCount: 320,
    boneCount: 1,
  },
  {
    file: 'sphere.glb',
    name: 'Eye Orb Sensor',
    category: 'details',
    owner: 'user_seed_creator_03',
    tags: [SEED_TAG, 'eye', 'orb', 'sensor', 'free', 'detail'],
    triCount: 768,
    boneCount: 1,
  },
  {
    file: 'torus.glb',
    name: 'Ring Collar Accent',
    category: 'details',
    owner: 'user_seed_creator_03',
    tags: [SEED_TAG, 'ring', 'collar', 'accent', 'detail'],
    triCount: 576,
    boneCount: 1,
  },
  {
    file: 'plane.glb',
    name: 'Wing Panel Detail',
    category: 'details',
    owner: 'user_seed_creator_02',
    tags: [SEED_TAG, 'wing', 'panel', 'detail', 'ai-generated'],
    triCount: 2,
    boneCount: 1,
  },
]

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a PlatformStats JSONB value for a listing */
function makePlatformStats({ triCount, boneCount, platforms }) {
  const result = {}

  if (platforms.includes('vrchat-pc')) {
    const rank = triCount <= 32000 ? 'Excellent'
      : triCount <= 70000 ? 'Good'
      : 'Medium'
    result['vrchat-pc'] = {
      passed: triCount <= 200000,
      rank,
      triCount,
      boneCount,
      skinnedMeshCount: 1,
      materialCount: 2,
      errors: [],
      warnings: triCount > 70000 ? ['Triangle count is high — consider optimising for Quest.'] : [],
    }
  }

  if (platforms.includes('vrchat-quest')) {
    const questRank = triCount <= 7500 ? 'Excellent'
      : triCount <= 10000 ? 'Good'
      : triCount <= 15000 ? 'Medium'
      : triCount <= 20000 ? 'Poor'
      : 'VeryPoor'
    const questPassed = triCount <= 20000   // ≤ Poor is acceptable for Quest listing
    result['vrchat-quest'] = {
      passed: questPassed,
      rank: questRank,
      triCount,
      boneCount,
      skinnedMeshCount: 1,
      materialCount: 1,
      errors: questPassed ? [] : [`Triangle count (${triCount.toLocaleString()}) is too high for Quest listings.`],
      warnings: [],
    }
  }

  if (platforms.includes('generic')) {
    result['generic'] = {
      passed: triCount <= 200000,
      triCount,
      boneCount,
      skinnedMeshCount: 1,
      materialCount: 2,
      errors: [],
      warnings: [],
    }
  }

  return result
}

// ---------------------------------------------------------------------------
// Step 1: Check idempotency
// ---------------------------------------------------------------------------
async function isAlreadySeeded() {
  const { data } = await supabase
    .from('creator_accounts')
    .select('user_id')
    .eq('user_id', 'user_seed_creator_01')
    .single()
  return !!data
}

// ---------------------------------------------------------------------------
// Step 2: Upload GLBs to Supabase Storage
// ---------------------------------------------------------------------------
async function uploadGlbs() {
  console.log('\n📦  Uploading GLB files to storage...')
  const urlMap = {} // file basename → public URL

  for (const def of GLB_DEFS) {
    const localPath = path.join(ASSETS_DIR, def.file)
    if (!fs.existsSync(localPath)) {
      console.warn(`  ⚠️  Not found, skipping: ${def.file}`)
      urlMap[def.file] = null
      continue
    }

    const storagePath = `${def.owner}/seed_${def.file}`

    // Check if already uploaded
    const { data: existing } = await supabase.storage
      .from(STORAGE_BUCKET)
      .list(def.owner, { search: `seed_${def.file}` })

    if (existing && existing.length > 0) {
      const { data: urlData } = supabase.storage
        .from(STORAGE_BUCKET)
        .getPublicUrl(storagePath)
      urlMap[def.file] = urlData.publicUrl
      console.log(`  ✓ Already uploaded: ${def.file}`)
      continue
    }

    const buffer = fs.readFileSync(localPath)
    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, buffer, {
        contentType: 'model/gltf-binary',
        upsert: false,
      })

    if (error) {
      console.error(`  ✗ Failed: ${def.file} — ${error.message}`)
      urlMap[def.file] = null
    } else {
      const { data: urlData } = supabase.storage
        .from(STORAGE_BUCKET)
        .getPublicUrl(storagePath)
      urlMap[def.file] = urlData.publicUrl
      console.log(`  ✓ Uploaded: ${def.file}`)
    }
  }

  return urlMap
}

// ---------------------------------------------------------------------------
// Step 3: Insert creator_accounts
// ---------------------------------------------------------------------------
async function insertCreators() {
  console.log('\n👤  Inserting creator accounts...')
  const { data, error } = await supabase
    .from('creator_accounts')
    .upsert(CREATORS, { onConflict: 'user_id' })
    .select('user_id')

  if (error) throw new Error(`creator_accounts insert failed: ${error.message}`)
  console.log(`  ✓ ${data.length} creator accounts upserted`)
}

// ---------------------------------------------------------------------------
// Step 4: Insert bits
// ---------------------------------------------------------------------------
async function insertBits(urlMap) {
  console.log('\n🔩  Inserting bits...')
  const bitRows = GLB_DEFS.map((def) => ({
    user_id: def.owner,
    name: def.name,
    description: `Seed bit: ${def.name}. Category: ${def.category}. Part of the Atomic Rig marketplace seed dataset.`,
    model_path: urlMap[def.file] ?? `seed-placeholder://${def.file}`,
    thumbnail_path: null,
    category: def.category,
    tags: def.tags,
    preferred_joint_types: [],
    bounding_box: null,
    vertex_count: def.triCount * 2, // rough proxy
    default_material: 'plastic',
    is_public: false,
    is_approved: true,
  }))

  const { data, error } = await supabase
    .from('bits')
    .insert(bitRows)
    .select('id, name, user_id')

  if (error) throw new Error(`bits insert failed: ${error.message}`)
  console.log(`  ✓ ${data.length} bits inserted`)

  // Return a map: bit name → { id, owner }
  const bitMap = {}
  for (const row of data) {
    bitMap[row.name] = { id: row.id, owner: row.user_id }
  }
  return bitMap
}

// ---------------------------------------------------------------------------
// Step 5: Insert marketplace_items
// ---------------------------------------------------------------------------
async function insertListings(bitMap) {
  console.log('\n🏪  Inserting marketplace listings...')

  const now = new Date().toISOString()

  /** Shorthand to look up a bit id by its display name */
  const bitId = (name) => bitMap[name]?.id ?? null

  const listings = [
    // ---- ACTIVE ----
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_01',
      title: 'Mech Drone Head V1',
      description: 'A sleek drone-style mechanical head with visor cutouts and antenna mounts. Great Excellent rank on PC and Quest.',
      price_usd: 4.99,
      bit_id: bitId('Mech Drone Head V1'),
      tags: [SEED_TAG, 'mech', 'head', 'drone', 'robot', 'vrchat'],
      category: 'heads',
      status: 'active',
      source: 'hand-crafted',
      commercial_use: true,
      compatible_platforms: ['vrchat-pc', 'vrchat-quest'],
      platform_stats: makePlatformStats({ triCount: 18400, boneCount: 12, platforms: ['vrchat-pc', 'vrchat-quest'] }),
      view_count: 284,
      purchase_count: 12,
      total_revenue: 59.88,
      average_rating: 4.6,
      review_count: 8,
      approved_at: now,
    },
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_02',
      title: 'Industrial Skull Helm',
      description: 'A grungy post-apocalyptic skull helmet. Heavy polycount but incredible detail. PC-only recommended.',
      price_usd: 9.99,
      bit_id: bitId('Industrial Skull Helm'),
      tags: [SEED_TAG, 'skull', 'grunge', 'head', 'industrial'],
      category: 'heads',
      status: 'active',
      source: 'hand-crafted',
      commercial_use: true,
      compatible_platforms: ['vrchat-pc'],
      platform_stats: makePlatformStats({ triCount: 24600, boneCount: 8, platforms: ['vrchat-pc'] }),
      view_count: 156,
      purchase_count: 5,
      total_revenue: 49.95,
      average_rating: 4.2,
      review_count: 3,
      approved_at: now,
    },
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_01',
      title: 'Grid Chest Plate',
      description: 'A modular grid-patterned chest plate with attachment points for shoulder and arm bits.',
      price_usd: 7.99,
      bit_id: bitId('Grid Chest Plate'),
      tags: [SEED_TAG, 'chest', 'torso', 'grid', 'mech', 'modular'],
      category: 'torsos',
      status: 'active',
      source: 'hand-crafted',
      commercial_use: true,
      compatible_platforms: ['vrchat-pc', 'vrchat-quest'],
      platform_stats: makePlatformStats({ triCount: 31200, boneCount: 20, platforms: ['vrchat-pc', 'vrchat-quest'] }),
      view_count: 201,
      purchase_count: 9,
      total_revenue: 71.91,
      average_rating: 4.8,
      review_count: 7,
      approved_at: now,
    },
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_01',
      title: 'Hydraulic Left Arm',
      description: 'A hydraulic piston-driven left arm bit with tubes and joints. Pairs well with Grid Chest Plate.',
      price_usd: 5.99,
      bit_id: bitId('Hydraulic Left Arm'),
      tags: [SEED_TAG, 'arm', 'hydraulic', 'left', 'mech'],
      category: 'arms',
      status: 'active',
      source: 'hand-crafted',
      commercial_use: true,
      compatible_platforms: ['vrchat-pc'],
      platform_stats: makePlatformStats({ triCount: 16900, boneCount: 14, platforms: ['vrchat-pc'] }),
      view_count: 97,
      purchase_count: 4,
      total_revenue: 23.96,
      average_rating: 4.0,
      review_count: 2,
      approved_at: now,
    },
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_03',
      title: 'Eye Orb Sensor',
      description: '🆓 Free! A glowing spherical sensor eye that fits most head sockets. Quest-friendly at Excellent rank.',
      price_usd: 0.00,
      bit_id: bitId('Eye Orb Sensor'),
      tags: [SEED_TAG, 'eye', 'orb', 'sensor', 'free', 'quest'],
      category: 'details',
      status: 'active',
      source: 'hand-crafted',
      commercial_use: true,
      compatible_platforms: ['vrchat-pc', 'vrchat-quest', 'generic'],
      platform_stats: makePlatformStats({ triCount: 768, boneCount: 1, platforms: ['vrchat-pc', 'vrchat-quest', 'generic'] }),
      view_count: 1203,
      purchase_count: 89,
      total_revenue: 0.00,
      average_rating: 4.9,
      review_count: 34,
      approved_at: now,
    },
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_03',
      title: 'Ring Collar Accent',
      description: 'A torus-shaped neck ring for adding flair to any chest/head combo.',
      price_usd: 1.99,
      bit_id: bitId('Ring Collar Accent'),
      tags: [SEED_TAG, 'ring', 'collar', 'neck', 'accent'],
      category: 'details',
      status: 'active',
      source: 'hand-crafted',
      commercial_use: true,
      compatible_platforms: ['generic'],
      platform_stats: makePlatformStats({ triCount: 576, boneCount: 1, platforms: ['generic'] }),
      view_count: 332,
      purchase_count: 18,
      total_revenue: 35.82,
      average_rating: 4.4,
      review_count: 11,
      approved_at: now,
    },
    {
      item_type: 'collection',
      creator_id: 'user_seed_creator_01',
      title: 'Mech Starter Pack',
      description: 'Everything you need to build a basic mech avatar: Head, Chest, and Arm in one budget bundle.',
      price_usd: 14.99,
      bit_ids: [
        bitId('Mech Drone Head V1'),
        bitId('Grid Chest Plate'),
        bitId('Hydraulic Left Arm'),
      ].filter(Boolean),
      tags: [SEED_TAG, 'bundle', 'mech', 'starter', 'collection'],
      category: 'collections',
      status: 'active',
      source: 'hand-crafted',
      commercial_use: true,
      compatible_platforms: ['vrchat-pc'],
      platform_stats: makePlatformStats({ triCount: 66500, boneCount: 46, platforms: ['vrchat-pc'] }),
      view_count: 445,
      purchase_count: 21,
      total_revenue: 314.79,
      average_rating: 4.7,
      review_count: 15,
      approved_at: now,
    },
    {
      item_type: 'collection',
      creator_id: 'user_seed_creator_02',
      title: 'Free Primitives Bundle',
      description: '🆓 Free primitive shapes — cone, cube, and cylinder — great for testing and blocking out builds.',
      price_usd: 0.00,
      bit_ids: [
        bitId('Cone Spike Detail'),
        bitId('Square Armour Pad'),
        bitId('Barrel Extension'),
      ].filter(Boolean),
      tags: [SEED_TAG, 'free', 'primitives', 'collection', 'starter'],
      category: 'collections',
      status: 'active',
      source: 'hand-crafted',
      commercial_use: true,
      compatible_platforms: ['vrchat-pc', 'vrchat-quest', 'generic'],
      platform_stats: makePlatformStats({ triCount: 812, boneCount: 3, platforms: ['vrchat-pc', 'vrchat-quest', 'generic'] }),
      view_count: 788,
      purchase_count: 67,
      total_revenue: 0.00,
      average_rating: 4.1,
      review_count: 22,
      approved_at: now,
    },
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_02',
      title: 'Wing Panel Detail',
      description: 'A low-poly wing panel generated from a concept sketch. AI-generated, commercially licensed.',
      price_usd: 2.99,
      bit_id: bitId('Wing Panel Detail'),
      tags: [SEED_TAG, 'wing', 'panel', 'ai', 'detail'],
      category: 'details',
      status: 'active',
      source: 'ai-generated',
      commercial_use: true,
      compatible_platforms: ['generic'],
      platform_stats: makePlatformStats({ triCount: 2, boneCount: 1, platforms: ['generic'] }),
      view_count: 73,
      purchase_count: 3,
      total_revenue: 8.97,
      average_rating: 3.7,
      review_count: 2,
      approved_at: now,
    },
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_01',
      title: 'Barrel Extension Tube',
      description: 'A cylindrical barrel attachment — weapon mods, arm extensions, or shoulder cannon bases.',
      price_usd: 3.49,
      bit_id: bitId('Barrel Extension'),
      tags: [SEED_TAG, 'barrel', 'cylinder', 'extension', 'weapon'],
      category: 'details',
      status: 'active',
      source: 'hand-crafted',
      commercial_use: true,
      compatible_platforms: ['vrchat-pc', 'vrchat-quest'],
      platform_stats: makePlatformStats({ triCount: 320, boneCount: 1, platforms: ['vrchat-pc', 'vrchat-quest'] }),
      view_count: 119,
      purchase_count: 6,
      total_revenue: 20.94,
      average_rating: null,
      review_count: 0,
      approved_at: now,
    },

    // ---- PENDING ----
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_03',
      title: 'Rivet Sleeve Arm',
      description: 'An arm sleeve studded with industrial rivets — awaiting platform validation.',
      price_usd: 6.99,
      bit_id: bitId('Rivet Sleeve Arm'),
      tags: [SEED_TAG, 'rivet', 'sleeve', 'arm', 'pending'],
      category: 'arms',
      status: 'pending',
      source: 'hand-crafted',
      commercial_use: true,
      compatible_platforms: ['vrchat-pc'],
      platform_stats: makePlatformStats({ triCount: 14200, boneCount: 12, platforms: ['vrchat-pc'] }),
      view_count: 0,
      purchase_count: 0,
      total_revenue: 0.00,
      average_rating: null,
      review_count: 0,
    },
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_02',
      title: 'Square Armour Pad (Listing)',
      description: 'A simple square armour pad detail piece — awaiting approval.',
      price_usd: 1.49,
      bit_id: bitId('Square Armour Pad'),
      tags: [SEED_TAG, 'cube', 'pad', 'armor', 'pending'],
      category: 'details',
      status: 'pending',
      source: 'hand-crafted',
      commercial_use: false,
      compatible_platforms: ['vrchat-pc', 'generic'],
      platform_stats: makePlatformStats({ triCount: 12, boneCount: 1, platforms: ['vrchat-pc', 'generic'] }),
      view_count: 0,
      purchase_count: 0,
      total_revenue: 0.00,
      average_rating: null,
      review_count: 0,
    },
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_02',
      title: 'Piston Leg Brace',
      description: 'Heavy-duty piston brace for the lower leg — hydraulic details in the knee joint.',
      price_usd: 8.99,
      bit_id: bitId('Piston Leg Brace'),
      tags: [SEED_TAG, 'piston', 'leg', 'brace', 'pending'],
      category: 'legs',
      status: 'pending',
      source: 'hand-crafted',
      commercial_use: true,
      compatible_platforms: ['vrchat-pc'],
      platform_stats: makePlatformStats({ triCount: 19700, boneCount: 16, platforms: ['vrchat-pc'] }),
      view_count: 0,
      purchase_count: 0,
      total_revenue: 0.00,
      average_rating: null,
      review_count: 0,
    },

    // ---- REJECTED ----
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_02',
      title: 'Oversized Polygon Mesh',
      description: 'An unoptimised raw scan. Exceeds triangle budget.',
      price_usd: 0.99,
      bit_id: bitId('Plated Core Torso'),
      tags: [SEED_TAG, 'rejected', 'oversized'],
      category: 'torsos',
      status: 'rejected',
      rejection_reason: 'Triangle count (892,400) far exceeds the maximum allowed for listings (200,000). Please decimate your mesh before resubmitting.',
      source: 'hand-crafted',
      commercial_use: false,
      compatible_platforms: [],
      platform_stats: {},
      view_count: 0,
      purchase_count: 0,
      total_revenue: 0.00,
      average_rating: null,
      review_count: 0,
    },
    {
      item_type: 'bit',
      creator_id: 'user_seed_creator_03',
      title: 'Untitled Upload',
      description: '',
      price_usd: 0.00,
      bit_id: bitId('Mech Back Panel'),
      tags: [SEED_TAG, 'rejected'],
      category: null,
      status: 'rejected',
      rejection_reason: 'Listing is missing a description and category. Please provide a meaningful description and select an appropriate category before resubmitting.',
      source: 'hand-crafted',
      commercial_use: true,
      compatible_platforms: [],
      platform_stats: {},
      view_count: 0,
      purchase_count: 0,
      total_revenue: 0.00,
      average_rating: null,
      review_count: 0,
    },
  ]

  const { data, error } = await supabase
    .from('marketplace_items')
    .insert(listings)
    .select('id, title, status')

  if (error) throw new Error(`marketplace_items insert failed: ${error.message}`)
  console.log(`  ✓ ${data.length} listings inserted (${listings.filter((l) => l.status === 'active').length} active, ${listings.filter((l) => l.status === 'pending').length} pending, ${listings.filter((l) => l.status === 'rejected').length} rejected)`)

  const listingMap = {}
  for (const row of data) listingMap[row.title] = row.id
  return listingMap
}

// ---------------------------------------------------------------------------
// Step 6: Insert sample purchases
// ---------------------------------------------------------------------------
async function insertPurchases(listingMap) {
  console.log('\n💳  Inserting sample purchases...')

  // creator_01 buys from others; creator_02 buys from creator_03
  const purchases = [
    {
      item_id: listingMap['Eye Orb Sensor'],
      buyer_id: 'user_seed_creator_01',
      creator_id: 'user_seed_creator_03',
      price_paid: 0.00,
      platform_fee: 0.00,
      creator_payout: 0.00,
      stripe_payment_intent_id: null,
      payment_status: 'completed',
    },
    {
      item_id: listingMap['Ring Collar Accent'],
      buyer_id: 'user_seed_creator_01',
      creator_id: 'user_seed_creator_03',
      price_paid: 1.99,
      platform_fee: 0.60,
      creator_payout: 1.39,
      stripe_payment_intent_id: 'pi_seed_ring_collar_001',
      payment_status: 'completed',
    },
    {
      item_id: listingMap['Industrial Skull Helm'],
      buyer_id: 'user_seed_creator_01',
      creator_id: 'user_seed_creator_02',
      price_paid: 9.99,
      platform_fee: 3.00,
      creator_payout: 6.99,
      stripe_payment_intent_id: 'pi_seed_skull_helm_001',
      payment_status: 'completed',
    },
    {
      item_id: listingMap['Eye Orb Sensor'],
      buyer_id: 'user_seed_creator_02',
      creator_id: 'user_seed_creator_03',
      price_paid: 0.00,
      platform_fee: 0.00,
      creator_payout: 0.00,
      stripe_payment_intent_id: null,
      payment_status: 'completed',
    },
  ].filter((p) => p.item_id) // skip if listing wasn't created

  if (purchases.length === 0) {
    console.log('  ⚠️  No valid listing IDs found — skipping purchases')
    return []
  }

  const { data, error } = await supabase
    .from('marketplace_purchases')
    .insert(purchases)
    .select('id, item_id')

  if (error) {
    // Unique constraint violation = already exists — that's fine on re-seed
    if (error.code === '23505') {
      console.log('  ✓ Purchases already exist — skipped')
      return []
    }
    throw new Error(`marketplace_purchases insert failed: ${error.message}`)
  }

  console.log(`  ✓ ${data.length} purchases inserted`)
  return data
}

// ---------------------------------------------------------------------------
// Step 7: Insert sample reviews
// ---------------------------------------------------------------------------
async function insertReviews(purchaseRows, listingMap) {
  if (purchaseRows.length < 2) {
    console.log('\n⭐  Not enough purchases for reviews — skipping')
    return
  }

  console.log('\n⭐  Inserting sample reviews...')

  // Match purchases to items
  const ringCollarPurchase = purchaseRows.find(
    (p) => p.item_id === listingMap['Ring Collar Accent']
  )
  const skullPurchase = purchaseRows.find(
    (p) => p.item_id === listingMap['Industrial Skull Helm']
  )

  const reviews = [
    ringCollarPurchase && {
      listing_id: listingMap['Ring Collar Accent'],
      purchase_id: ringCollarPurchase.id,
      reviewer_id: 'user_seed_creator_01',
      rating: 5,
      review_text: 'Perfect little accent piece — dropped right onto the neck joint with zero fuss. Great value for the price.',
      is_verified_purchase: true,
      moderation_status: 'approved',
    },
    skullPurchase && {
      listing_id: listingMap['Industrial Skull Helm'],
      purchase_id: skullPurchase.id,
      reviewer_id: 'user_seed_creator_01',
      rating: 4,
      review_text: 'Incredible detail. Slightly high poly but worth it for PC-only worlds. Wish it had a Quest variant.',
      is_verified_purchase: true,
      moderation_status: 'approved',
    },
  ].filter(Boolean)

  if (reviews.length === 0) {
    console.log('  ⚠️  Could not match purchases to listings — skipping reviews')
    return
  }

  const { data, error } = await supabase
    .from('listing_reviews')
    .insert(reviews)
    .select('id')

  if (error) {
    if (error.code === '23505') {
      console.log('  ✓ Reviews already exist — skipped')
      return
    }
    console.warn(`  ⚠️  Reviews insert failed (non-fatal): ${error.message}`)
    return
  }

  console.log(`  ✓ ${data.length} reviews inserted`)
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log('🌱  Atomic Rig Marketplace Seed Script')
  console.log('=====================================')
  console.log(`   Supabase: ${SUPABASE_URL}`)
  console.log(`   Assets:   ${ASSETS_DIR}`)

  if (!fs.existsSync(ASSETS_DIR)) {
    console.error(`\n✗ Assets directory not found: ${ASSETS_DIR}`)
    process.exit(1)
  }

  // Idempotency guard
  if (!process.env.FORCE_RESEED && (await isAlreadySeeded())) {
    console.log('\n⚡  Seed data already exists. Run with FORCE_RESEED=1 to re-seed.')
    console.log('   (Existing data was not modified.)')
    process.exit(0)
  }

  // When force-reseeding, wipe existing seed rows first to avoid UNIQUE conflicts
  if (process.env.FORCE_RESEED) {
    console.log('\n🧹  Force re-seed: cleaning existing seed data first...')
    const SEED_CREATOR_IDS = CREATORS.map(c => c.user_id)

    // Fetch seed listing ids first (needed for FK deletes)
    const { data: seedListings } = await supabase
      .from('marketplace_items')
      .select('id')
      .contains('tags', [SEED_TAG])
    const seedListingIds = (seedListings ?? []).map(r => r.id)

    if (seedListingIds.length > 0) {
      await supabase.from('listing_reviews').delete().in('listing_id', seedListingIds)
      const { data: seedPurchases } = await supabase
        .from('marketplace_purchases').select('id').in('item_id', seedListingIds)
      const seedPurchaseIds = (seedPurchases ?? []).map(r => r.id)
      if (seedPurchaseIds.length > 0) {
        await supabase.from('purchase_access').delete().in('purchase_id', seedPurchaseIds)
      }
      await supabase.from('marketplace_purchases').delete().in('item_id', seedListingIds)
      await supabase.from('marketplace_items').delete().in('id', seedListingIds)
    }

    await supabase.from('bits').delete().in('user_id', SEED_CREATOR_IDS)
    await supabase.from('creator_accounts').delete().in('user_id', SEED_CREATOR_IDS)
    // Also clean orphaned purchases where both buyer and creator are seed accounts
    await supabase.from('marketplace_purchases').delete().in('buyer_id', SEED_CREATOR_IDS)
    console.log('  ✓ Existing seed data removed')
  }

  try {
    const urlMap = await uploadGlbs()
    await insertCreators()
    const bitMap = await insertBits(urlMap)
    const listingMap = await insertListings(bitMap)
    const purchaseRows = await insertPurchases(listingMap)
    await insertReviews(purchaseRows, listingMap)

    console.log('\n✅  Seed complete!')
    console.log('\n   Browse the marketplace at: http://localhost:3000/marketplace')
    console.log('   View creator listings at:  http://localhost:3000/marketplace/creator')
    console.log('\n   To clean up seed data:')
    console.log('   node scripts/clean-marketplace-seeds.mjs')
  } catch (err) {
    console.error('\n✗ Seed failed:', err.message)
    process.exit(1)
  }
}

main()
