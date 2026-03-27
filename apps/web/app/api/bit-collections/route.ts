/**
 * API Route: Bit Collections
 * 
 * GET  /api/bit-collections     - List user's bit collections
 * POST /api/bit-collections     - Create a new bit collection
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedUserId } from '@/lib/apiAuth'
import { getBit } from '@/lib/bitCatalog'

// GET /api/bit-collections - List user's bit collections
export async function GET(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId(request)

    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const supabase = getSupabaseAdmin()
    const { data, error } = await supabase
      .from('bit_collections')
      .select('id, name, description, root_bone, bit_count, tags, thumbnail_url, created_at, updated_at, data')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })

    if (error) {
      console.error('[bit-collections API] List error:', error)
      return NextResponse.json({ error: 'Failed to fetch collections' }, { status: 500 })
    }

    // Map to BitCollectionSummary format
    const collections = (data || []).map((row: any) => {
      const bits: Array<{ bitId: string }> = row.data?.bits ?? []
      const bitThumbnails: string[] = bits
        .map((b) => getBit(b.bitId)?.thumbnailPath)
        .filter((url): url is string => Boolean(url))

      return {
        id: row.id,
        collectionId: row.data?.collectionId || row.id,
        name: row.name,
        description: row.description || '',
        rootBone: row.root_bone || '',
        bitCount: row.bit_count || 0,
        tags: row.tags || [],
        // Prefer the dedicated thumbnail_url column; fall back to the data URL
        // stored inside the JSONB data field for older collections that were saved
        // before thumbnail_url was written to the column.
        thumbnail: row.thumbnail_url || row.data?.thumbnail || null,
        bitThumbnails,
        bitIds: bits.map(b => b.bitId),
        // Full bit instance data so the thumbnail updater can do a 3D positioned render
        bits: (Array.isArray(row.data?.bits) ? row.data.bits : []).map((b: any) => ({
          bitId: b.bitId,
          jointId: b.jointId,
          transform: b.transform,
        })),
        createdDate: row.created_at,
        lastModified: row.updated_at,
        // Expose the first bit ID so admin tools (thumbnail-updater) can resolve
        // a representative model without fetching the full JSONB payload.
        firstBitId: bits[0]?.bitId || null,
      }
    })

    return NextResponse.json({ collections })
  } catch (error) {
    console.error('[bit-collections API] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/bit-collections - Create a new bit collection
export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId(request)

    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      )
    }

    let body
    try {
      body = await request.json()
    } catch (parseError) {
      console.error('[bit-collections API] Failed to parse request body:', parseError)
      return NextResponse.json(
        { error: 'Invalid request body' },
        { status: 400 }
      )
    }

    const { name, description, data, tags, thumbnail_url } = body

    console.log('[bit-collections API] POST request body:', { 
      name, 
      description, 
      hasData: !!data, 
      dataType: typeof data,
      dataKeys: data ? Object.keys(data) : 'no data',
      tags, 
      thumbnail_url 
    })

    if (!name) {
      return NextResponse.json(
        { error: 'Name is required' },
        { status: 400 }
      )
    }

    if (!data) {
      return NextResponse.json(
        { error: 'Data is required' },
        { status: 400 }
      )
    }

    // Validate that data contains bits
    if (!data.bits) {
      return NextResponse.json(
        { error: 'Data must contain bits array' },
        { status: 400 }
      )
    }

    if (!Array.isArray(data.bits)) {
      return NextResponse.json(
        { error: 'Data.bits must be an array' },
        { status: 400 }
      )
    }

    if (data.bits.length === 0) {
      return NextResponse.json(
        { error: 'Collection must contain at least one bit' },
        { status: 400 }
      )
    }

    const supabase = getSupabaseAdmin()
    
    console.log('[bit-collections API] About to insert:', {
      user_id: userId,
      name,
      hasData: !!data,
      dataBitsLength: data.bits?.length,
      dataSample: {
        version: data.version,
        collectionId: data.collectionId,
        rootBone: data.rootBone,
        bitsCount: data.bits?.length,
        firstBit: data.bits?.[0]
      }
    })
    
    const { data: collection, error } = await supabase
      .from('bit_collections')
      .insert({
        user_id: userId,
        name,
        description: description || '',
        data,
        root_bone: data.rootBone || null,
        tags: tags || [],
        bit_count: data.bits?.length || 0,
        thumbnail_url: thumbnail_url || null
      } as any)
      .select()
      .single()

    if (error) {
      // Handle unique constraint violation
      if (error.code === '23505') {
        return NextResponse.json(
          { error: `A collection named "${name}" already exists. Please choose a different name.` },
          { status: 409 }
        )
      }
      console.error('[bit-collections API] Create error:', error)
      return NextResponse.json({ error: 'Failed to create collection' }, { status: 500 })
    }

    console.log('[bit-collections API] Successfully inserted collection:', {
      id: (collection as any).id,
      name: (collection as any).name,
      hasData: !!(collection as any).data,
      dataType: typeof (collection as any).data,
      dataBitsLength: (collection as any).data?.bits?.length
    })

    return NextResponse.json({ collection }, { status: 201 })
  } catch (error) {
    console.error('[bit-collections API] Error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
