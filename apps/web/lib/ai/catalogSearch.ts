/**
 * AI Assistant Catalog Search (RAG layer)
 *
 * searchBitsForBuild: bucketed retrieval for BUILD mode.
 * Runs one query per body region in parallel, each trying FTS relevance
 * first then falling back to region-only. This guarantees the AI always
 * receives candidate bits for every bone group regardless of how the
 * user worded the prompt.
 *
 * searchBitsForPrompt: legacy single-query search (kept for ad-hoc use).
 *
 * NAMING NOTE: Bits are queried by JSONB containment against the `labels`
 * column (labels->region). The AI receives Mixamo bone names derived from
 * regionToMixamo() so it can emit valid boneName values in add_bit actions.
 */

import { getSupabaseAdmin } from '@/lib/supabase'
import { regionToMixamo, LABEL_CATEGORIES } from '@/lib/constants/bitLabels'
import type { BitContext } from './types'

const BITS_PER_REGION = 5

// Generic region label values (matches labels->region in DB). Excludes 'universal'.
const BODY_REGION_LABELS = LABEL_CATEGORIES
  .find((c) => c.id === 'region')!
  .predefined.map((l) => l.value)
  .filter((v) => v !== 'universal')
// ['head', 'torso', 'arms', 'hands', 'fingers', 'legs', 'feet']

function promptToTsquery(prompt: string): string {
  const words = prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .map((w) => `${w}:*`)
  return words.join(' & ')
}

function promptToOrQuery(prompt: string): string {
  const words = prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .map((w) => `${w}:*`)
  return words.join(' | ')
}

const BIT_SELECT = 'id, name, category, description, tags, preferred_joint_types, labels'

async function fetchRegionBits(
  regionLabel: string,
  andQuery: string,
  orQuery: string,
): Promise<BitContext[]> {
  const supabase = getSupabaseAdmin()
  const jsonbFilter = JSON.stringify({ region: [regionLabel] })

  if (andQuery) {
    try {
      const { data } = await supabase
        .from('bits')
        .select(BIT_SELECT)
        .eq('is_approved', true)
        .contains('labels', jsonbFilter)
        .textSearch('search_vector', andQuery)
        .limit(BITS_PER_REGION)
      if (data && data.length >= 2) return (data as any[]).map(rowToBitContext)
    } catch { /* fall through */ }

    try {
      const { data } = await supabase
        .from('bits')
        .select(BIT_SELECT)
        .eq('is_approved', true)
        .contains('labels', jsonbFilter)
        .textSearch('search_vector', orQuery)
        .limit(BITS_PER_REGION)
      if (data && data.length >= 1) return (data as any[]).map(rowToBitContext)
    } catch { /* fall through */ }
  }

  const { data } = await supabase
    .from('bits')
    .select(BIT_SELECT)
    .eq('is_approved', true)
    .contains('labels', jsonbFilter)
    .limit(BITS_PER_REGION)

  return ((data ?? []) as any[]).map(rowToBitContext)
}

// Minimum labeled bits before we supplement with label-free fallback.
// Covers catalogs where bits were uploaded before the label system existed.
const LABELED_BITS_MINIMUM = 5

/**
 * Bucketed retrieval for BUILD mode.
 * Returns up to BITS_PER_REGION bits per body region, deduplicated.
 * Typically yields 20–30 unique bits covering all bone groups.
 *
 * Falls back to a label-free query when the labeled catalog is too sparse
 * (e.g. bits uploaded before the labels system was introduced).
 */
export async function searchBitsForBuild(prompt: string): Promise<BitContext[]> {
  const andQuery = promptToTsquery(prompt)
  const orQuery = promptToOrQuery(prompt)

  const regionResults = await Promise.all(
    BODY_REGION_LABELS.map((label) => fetchRegionBits(label, andQuery, orQuery)),
  )

  const seen = new Set<string>()
  const bits: BitContext[] = []
  for (const regionBits of regionResults) {
    for (const bit of regionBits) {
      if (!seen.has(bit.id)) {
        seen.add(bit.id)
        bits.push(bit)
      }
    }
  }

  // If labeled catalog is too sparse, supplement with label-free fallback so
  // the AI always receives a usable set of candidates regardless of label coverage.
  if (bits.length < LABELED_BITS_MINIMUM) {
    const extra = await fetchLabelFreeFallback(prompt, seen)
    bits.push(...extra)
  }

  return bits
}

/**
 * Label-free fallback for catalogs where bits lack JSONB labels.
 * Tries FTS first, then returns any approved bits up to 20.
 * rowToBitContext handles legacy preferred_joint_types → preferredBones mapping.
 */
async function fetchLabelFreeFallback(
  prompt: string,
  seen: Set<string>,
): Promise<BitContext[]> {
  const supabase = getSupabaseAdmin()
  const andQuery = promptToTsquery(prompt)
  const orQuery = promptToOrQuery(prompt)

  let rows: any[] | null = null

  if (andQuery) {
    try {
      const { data } = await supabase
        .from('bits')
        .select(BIT_SELECT)
        .eq('is_approved', true)
        .textSearch('search_vector', andQuery)
        .limit(20)
      if (data && data.length >= 2) rows = data
    } catch { /* fall through */ }

    if (!rows && orQuery) {
      try {
        const { data } = await supabase
          .from('bits')
          .select(BIT_SELECT)
          .eq('is_approved', true)
          .textSearch('search_vector', orQuery)
          .limit(20)
        if (data && data.length >= 1) rows = data
      } catch { /* fall through */ }
    }
  }

  if (!rows) {
    const { data } = await supabase
      .from('bits')
      .select(BIT_SELECT)
      .eq('is_approved', true)
      .limit(20)
    rows = data ?? []
  }

  return (rows as any[])
    .filter((row) => !seen.has(row.id))
    .map(rowToBitContext)
}

/**
 * Single-query FTS search. Kept for ad-hoc / non-build uses.
 */
export async function searchBitsForPrompt(prompt: string): Promise<BitContext[]> {
  const supabase = getSupabaseAdmin()
  const andQuery = promptToTsquery(prompt)

  const { data: andResults } = await supabase
    .rpc('search_bits_fts' as any, { query_text: andQuery, max_results: 15 } as any)
  const andBits = (andResults ?? []) as any[]
  if (andBits.length >= 3) return andBits.map(rowToBitContext)

  const orQuery = promptToOrQuery(prompt)
  const { data: orResults } = await supabase
    .rpc('search_bits_fts' as any, { query_text: orQuery, max_results: 15 } as any)
  const orBits = (orResults ?? []) as any[]
  if (orBits.length > 0) return orBits.map(rowToBitContext)

  const { data: fallbackBits } = await supabase
    .from('bits')
    .select('id, name, category, description, tags, preferred_joint_types, labels')
    .eq('is_approved', true)
    .limit(15)

  return ((fallbackBits ?? []) as any[]).map(rowToBitContext)
}

function rowToBitContext(row: any): BitContext {
  if (!row?.id || !row?.name) {
    throw new Error(`Malformed bit row: ${JSON.stringify(row)}`)
  }

  const regionLabels: string[] = row.labels?.region ?? []
  let preferredBones: string[]
  if (regionLabels.length > 0) {
    const seen = new Set<string>()
    preferredBones = []
    for (const region of regionLabels) {
      for (const bone of regionToMixamo(region)) {
        if (!seen.has(bone)) { seen.add(bone); preferredBones.push(bone) }
      }
    }
  } else {
    // Legacy: translate old anatomy names to Mixamo for bits not yet migrated
    const rawPreferred: string[] = Array.isArray(row.preferred_joint_types)
      ? row.preferred_joint_types
      : []
    const CATALOG_TO_MIXAMO_LEGACY: Record<string, string[]> = {
      HeadTop: ['Head'], HeadFront: ['Head'], HeadBack: ['Head'], HeadLeft: ['Head'], HeadRight: ['Head'],
      TorsoTop: ['Spine2'], TorsoFront: ['Spine1', 'Spine2'], TorsoBack: ['Spine1'],
      TorsoLeft: ['Spine1'], TorsoRight: ['Spine1'], TorsoBottom: ['Hips'],
      LeftShoulder: ['LeftShoulder'], RightShoulder: ['RightShoulder'],
      LeftElbow: ['LeftArm', 'LeftForeArm'], RightElbow: ['RightArm', 'RightForeArm'],
      LeftWrist: ['LeftHand'], RightWrist: ['RightHand'],
      LeftThumb: ['LeftHandThumb1', 'LeftHandThumb2', 'LeftHandThumb3'],
      RightThumb: ['RightHandThumb1', 'RightHandThumb2', 'RightHandThumb3'],
      LeftIndex: ['LeftHandIndex1', 'LeftHandIndex2', 'LeftHandIndex3'],
      RightIndex: ['RightHandIndex1', 'RightHandIndex2', 'RightHandIndex3'],
      LeftMiddle: ['LeftHandMiddle1', 'LeftHandMiddle2', 'LeftHandMiddle3'],
      RightMiddle: ['RightHandMiddle1', 'RightHandMiddle2', 'RightHandMiddle3'],
      LeftRing: ['LeftHandRing1', 'LeftHandRing2', 'LeftHandRing3'],
      RightRing: ['RightHandRing1', 'RightHandRing2', 'RightHandRing3'],
      LeftPinky: ['LeftHandPinky1', 'LeftHandPinky2', 'LeftHandPinky3'],
      RightPinky: ['RightHandPinky1', 'RightHandPinky2', 'RightHandPinky3'],
      LeftHip: ['LeftUpLeg'], RightHip: ['RightUpLeg'],
      LeftKnee: ['LeftLeg'], RightKnee: ['RightLeg'],
      LeftAnkle: ['LeftFoot'], RightAnkle: ['RightFoot'],
    }
    const seen = new Set<string>()
    preferredBones = []
    for (const name of rawPreferred) {
      for (const bone of CATALOG_TO_MIXAMO_LEGACY[name] ?? [name]) {
        if (!seen.has(bone)) { seen.add(bone); preferredBones.push(bone) }
      }
    }
  }

  return {
    id: row.id,
    name: row.name,
    category: row.category ?? '',
    description: row.description ?? '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    preferredBones,
  }
}
