/**
 * API Route: Creator Status
 *
 * GET /api/marketplace/creator/status
 *   — Returns whether the authenticated user has a creator account.
 *   — Lightweight check used by client-side components (navbar, sidebar).
 */

import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'

export async function GET() {
  const { userId } = await auth()

  if (!userId) {
    return NextResponse.json({ isCreator: false })
  }

  try {
    const supabase = getSupabaseAdmin()
    const { data } = await supabase
      .from('creator_accounts')
      .select('user_id, terms_accepted')
      .eq('user_id', userId)
      .maybeSingle()

    return NextResponse.json({
      isCreator: !!(data?.terms_accepted),
    })
  } catch {
    return NextResponse.json({ isCreator: false })
  }
}
