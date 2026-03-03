/**
 * API Route: Admin — Dismiss Report
 *
 * PATCH /api/admin/marketplace/reports/[id]/dismiss
 *   — Admin only; marks a report as 'reviewed' (dismissed).
 */

import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import { requireAdminAuth } from '@/lib/adminAuth'

export async function PATCH(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireAdminAuth()
    if (authResult instanceof NextResponse) return authResult
    const { userId: adminId } = authResult

    const { id } = await params
    const supabase = getSupabaseAdmin()

    const { error } = await supabase
      .from('marketplace_reports')
      .update({ status: 'dismissed', reviewed_by: adminId })
      .eq('id', id)

    if (error) {
      console.error('[admin/reports/dismiss] Update error:', error)
      return NextResponse.json({ error: 'Failed to dismiss report' }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[admin/reports/dismiss] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
