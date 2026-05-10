import type { MarketplaceListing } from './types/marketplace'

type SupabaseLike = {
  from: (table: string) => {
    select: (cols: string) => {
      in: (col: string, ids: string[]) => Promise<{ data: unknown[] | null; error: unknown }>
      or: (query: string) => Promise<{ data: unknown[] | null; error: unknown }>
    }
  }
}

export async function computeIntegrityWarnings(
  listings: MarketplaceListing[],
  supabase: SupabaseLike
): Promise<Map<string, string[]>> {
  const warnings = new Map<string, string[]>()
  if (listings.length === 0) return warnings

  // ---- Bit listings ----
  const bitListings = listings.filter(l => l.itemType === 'bit' && l.bitId)
  if (bitListings.length > 0) {
    const ids = bitListings.map(l => l.bitId!)
    const { data, error: bitsError } = await supabase.from('bits').select('id').in('id', ids)
    if (bitsError) throw new Error(`integrity check failed querying bits: ${(bitsError as any)?.message ?? bitsError}`)
    const found = new Set((data ?? []).map((r: any) => r.id))
    for (const l of bitListings) {
      if (!found.has(l.bitId!)) {
        warnings.set(l.id, ['Bit not found — this listing references a deleted bit.'])
      }
    }
  }

  // ---- Collection listings ----
  const collListings = listings.filter(l => l.itemType === 'collection' && l.bitIds?.[0])
  if (collListings.length > 0) {
    // For collection listings, bitIds[0] is the bit_collections DB row ID (not the schema-level collectionId UUID)
    const collDbIds = collListings.map(l => l.bitIds![0])
    const { data: collRows, error: collError } = await supabase.from('bit_collections').select('id, data').in('id', collDbIds)
    if (collError) throw new Error(`integrity check failed querying bit_collections: ${(collError as any)?.message ?? collError}`)
    const collMap = new Map((collRows ?? []).map((c: any) => [c.id, c]))

    const allBitIds: string[] = []
    for (const c of collRows ?? []) {
      const bits: Array<{ bitId: string }> = (c as any).data?.bits ?? []
      allBitIds.push(...bits.map(b => b.bitId))
    }
    const uniqueBitIds = [...new Set(allBitIds)]
    let foundBitIds = new Set<string>()
    if (uniqueBitIds.length > 0) {
      const { data: bitRows } = await supabase.from('bits').select('id').in('id', uniqueBitIds)
      foundBitIds = new Set((bitRows ?? []).map((b: any) => b.id))
    }

    for (const l of collListings) {
      const coll = collMap.get(l.bitIds![0])
      if (!coll) {
        warnings.set(l.id, ['Collection not found — this listing references a deleted collection.'])
        continue
      }
      const bits: Array<{ bitId: string }> = (coll as any).data?.bits ?? []
      const missing = bits.filter(b => !foundBitIds.has(b.bitId)).map(b => b.bitId)
      if (missing.length > 0) {
        warnings.set(l.id, [
          `Missing bits: ${missing.join(', ')} — some bits in the collection no longer exist.`,
        ])
      }
    }
  }

  // ---- Avatar listings ----
  const avatarListings = listings.filter(l => l.itemType === 'avatar' && l.avatarId)
  if (avatarListings.length > 0) {
    const avatarIds = avatarListings.map(l => l.avatarId!)
    const { data: avatarRows, error: avatarError } = await supabase.from('avatars').select('id, data').in('id', avatarIds)
    if (avatarError) throw new Error(`integrity check failed querying avatars: ${(avatarError as any)?.message ?? avatarError}`)
    const avatarMap = new Map((avatarRows ?? []).map((a: any) => [a.id, a]))

    const allSchemaCollIds: string[] = []
    for (const a of avatarRows ?? []) {
      const refs: Array<{ collectionId: string }> = (a as any).data?.appliedCollections ?? []
      allSchemaCollIds.push(...refs.map(r => r.collectionId))
    }
    const uniqueSchemaCollIds = [...new Set(allSchemaCollIds)]

    // Query bit_collections by schema-level collectionId stored inside JSONB data
    const foundCollsBySchemaId = new Map<string, any>()
    if (uniqueSchemaCollIds.length > 0) {
      const safeIds = uniqueSchemaCollIds.filter(id => /^[\w-]+$/.test(id))
      const { data: collRows } = safeIds.length > 0
        ? await supabase
            .from('bit_collections')
            .select('id, data')
            .or(safeIds.map(id => `data->>collectionId.eq.${id}`).join(','))
        : { data: [] }
      for (const c of collRows ?? []) {
        const schemaId = (c as any).data?.collectionId
        if (schemaId) foundCollsBySchemaId.set(schemaId, c)
      }
    }

    // Gather all bit IDs from found collections to batch-check in one query
    const allBitIds: string[] = []
    for (const [, coll] of foundCollsBySchemaId) {
      const bits: Array<{ bitId: string }> = coll.data?.bits ?? []
      allBitIds.push(...bits.map((b: any) => b.bitId))
    }
    const uniqueBitIds = [...new Set(allBitIds)]
    let foundBitIds = new Set<string>()
    if (uniqueBitIds.length > 0) {
      const { data: bitRows } = await supabase.from('bits').select('id').in('id', uniqueBitIds)
      foundBitIds = new Set((bitRows ?? []).map((b: any) => b.id))
    }

    for (const l of avatarListings) {
      const avatar = avatarMap.get(l.avatarId!)
      if (!avatar) {
        warnings.set(l.id, ['Avatar not found — this listing references a deleted avatar.'])
        continue
      }
      const refs: Array<{ collectionId: string }> = (avatar as any).data?.appliedCollections ?? []
      const listingWarnings: string[] = []

      const missingCollCount = refs.filter(r => !foundCollsBySchemaId.has(r.collectionId)).length
      if (missingCollCount > 0) {
        listingWarnings.push(
          `Missing collections: ${missingCollCount} collection(s) referenced by this avatar no longer exist.`
        )
      }

      const missingBits: string[] = []
      for (const ref of refs) {
        const coll = foundCollsBySchemaId.get(ref.collectionId)
        if (coll) {
          const bits: Array<{ bitId: string }> = coll.data?.bits ?? []
          missingBits.push(...bits.filter((b: any) => !foundBitIds.has(b.bitId)).map((b: any) => b.bitId))
        }
      }
      const uniqueMissing = [...new Set(missingBits)]
      if (uniqueMissing.length > 0) {
        listingWarnings.push(
          `Missing bits: ${uniqueMissing.join(', ')} — some bits inside referenced collections no longer exist.`
        )
      }

      if (listingWarnings.length > 0) warnings.set(l.id, listingWarnings)
    }
  }

  return warnings
}
