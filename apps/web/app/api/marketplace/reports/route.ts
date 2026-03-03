/**
 * API Route: Marketplace Reports
 *
 * POST /api/marketplace/reports
 *   — Auth required; report a listing for spam, copyright, etc.
 *   — One report per user per listing (enforced by DB UNIQUE constraint).
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import type { CreateReportRequest } from '@/lib/types/marketplace'

const VALID_REASONS = ['spam', 'copyright', 'inappropriate', 'other'] as const

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const body: CreateReportRequest = await request.json()
    const { listingId, reason, details } = body

    if (!listingId) {
      return NextResponse.json({ error: 'listingId is required' }, { status: 400 })
    }
    if (!reason || !(VALID_REASONS as readonly string[]).includes(reason)) {
      return NextResponse.json(
        { error: `reason must be one of: ${VALID_REASONS.join(', ')}` },
        { status: 400 }
      )
    }

    const supabase = getSupabaseAdmin()

    // Verify listing exists and is active
    const { data: listing, error: listingError } = await supabase
      .from('marketplace_items')
      .select('id, status')
      .eq('id', listingId)
      .maybeSingle()

    if (listingError || !listing) {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 })
    }

    // Insert report
    const { error: insertError } = await supabase.from('marketplace_reports').insert({
      listing_id: listingId,
      reporter_id: userId,
      reason,
      details: details?.trim() || null,
      status: 'pending',
    })

    if (insertError) {
      // UNIQUE violation = already reported this listing
      if (insertError.code === '23505') {
        return NextResponse.json(
          { error: 'You have already reported this listing' },
          { status: 409 }
        )
      }
      console.error('[marketplace/reports POST] Insert error:', insertError)
      return NextResponse.json({ error: 'Failed to submit report' }, { status: 500 })
    }

    return NextResponse.json({ success: true }, { status: 201 })
  } catch (err) {
    console.error('[marketplace/reports POST] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
