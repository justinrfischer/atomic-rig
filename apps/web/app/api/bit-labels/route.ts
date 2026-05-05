/**
 * GET /api/bit-labels
 *
 * Returns all label options grouped by category.
 * Merges predefined labels (from constants) with approved user-created
 * labels from bit_label_registry.
 * No auth required — labels are public catalog metadata.
 */

import { NextResponse } from 'next/server'
import { getSupabaseAdminAny } from '@/lib/supabase'
import { LABEL_CATEGORIES } from '@/lib/constants/bitLabels'

export async function GET() {
  const supabase = getSupabaseAdminAny()

  const { data: registry } = await supabase
    .from('bit_label_registry')
    .select('category, value')
    .eq('is_approved', true)
    .order('use_count', { ascending: false })

  const registryByCategory: Record<string, string[]> = {}
  for (const row of (registry as Array<{ category: string; value: string }>) ?? []) {
    if (!registryByCategory[row.category]) registryByCategory[row.category] = []
    registryByCategory[row.category].push(row.value)
  }

  const result = LABEL_CATEGORIES.map((cat) => {
    const predefinedValues = new Set(cat.predefined.map((l) => l.value))
    const userAdded = (registryByCategory[cat.id] ?? [])
      .filter((v) => !predefinedValues.has(v))
      .map((v) => ({ value: v, label: v }))

    return {
      id: cat.id,
      label: cat.label,
      description: cat.description,
      multiSelect: cat.multiSelect,
      options: [...cat.predefined, ...userAdded],
    }
  })

  return NextResponse.json({ categories: result })
}
