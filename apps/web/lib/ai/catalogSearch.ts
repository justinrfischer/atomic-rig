/**
 * AI Assistant Catalog Search (RAG layer)
 *
 * Uses PostgreSQL full-text search to retrieve the most relevant bits
 * for a given prompt. This replaces vector embeddings at MVP scale —
 * the bit catalog is small enough (~90 bits) that tsvector + tsquery
 * provides excellent recall without embedding infrastructure.
 */

import { getSupabaseAdmin } from '@/lib/supabase'
import type { BitContext } from './types'

const MAX_RESULTS = 15

/**
 * Convert a natural language prompt into a tsquery-compatible string.
 * Splits into words, removes short stop words, joins with & (AND) logic.
 * Falls back to OR logic if AND returns no results.
 */
function promptToTsquery(prompt: string): string {
  const words = prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .map((w) => `${w}:*`) // prefix match so "arm" matches "armor"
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

/**
 * Retrieve up to MAX_RESULTS bits most relevant to the given prompt.
 * Falls back to OR query if AND query returns fewer than 3 results.
 * Falls back to all active bits if search returns nothing at all.
 */
export async function searchBitsForPrompt(prompt: string): Promise<BitContext[]> {
  const supabase = getSupabaseAdmin()

  const andQuery = promptToTsquery(prompt)

  // Try AND query first (higher precision)
  const { data: andResults } = await supabase
    .rpc('search_bits_fts' as any, {
      query_text: andQuery,
      max_results: MAX_RESULTS,
    } as any)

  const andBits = (andResults ?? []) as any[]

  if (andBits.length >= 3) {
    return andBits.map(rowToBitContext)
  }

  // Fall back to OR query (higher recall)
  const orQuery = promptToOrQuery(prompt)
  const { data: orResults } = await supabase
    .rpc('search_bits_fts' as any, {
      query_text: orQuery,
      max_results: MAX_RESULTS,
    } as any)

  const orBits = (orResults ?? []) as any[]

  if (orBits.length > 0) {
    return orBits.map(rowToBitContext)
  }

  // Final fallback: return a sample of approved bits
  const { data: fallbackBits } = await supabase
    .from('bits')
    .select('id, name, category, description, tags, preferred_joint_types')
    .eq('is_approved', true)
    .limit(MAX_RESULTS)

  return ((fallbackBits ?? []) as any[]).map(rowToBitContext)
}

function rowToBitContext(row: any): BitContext {
  if (!row?.id || !row?.name) {
    throw new Error(`Malformed bit row from search_bits_fts: ${JSON.stringify(row)}`)
  }
  return {
    id: row.id,
    name: row.name,
    category: row.category ?? '',
    description: row.description ?? '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    preferredBones: Array.isArray(row.preferred_joint_types) ? row.preferred_joint_types : [],
  }
}
