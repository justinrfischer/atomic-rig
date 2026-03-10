import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'

// GET /api/admin/beta-signups — paginated list
export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth instanceof NextResponse) return auth

  const supabase = getSupabaseAdmin()
  const { searchParams } = new URL(req.url)
  const status = searchParams.get('status') // pending | approved | denied | all
  const page = Math.max(0, Number(searchParams.get('page') ?? '0'))
  const pageSize = 50

  let query = supabase
    .from('beta_signups')
    .select('id, name, email, interest, status, ip_address, created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(page * pageSize, (page + 1) * pageSize - 1)

  if (status && status !== 'all') {
    query = query.eq('status', status)
  }

  const { data, error, count } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ data, count })
}

// PATCH /api/admin/beta-signups — set status on one or many
export async function PATCH(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth instanceof NextResponse) return auth

  let body: { ids?: string[]; status?: string }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }

  const { ids, status } = body
  if (!Array.isArray(ids) || ids.length === 0) {
    return NextResponse.json({ error: 'ids[] required' }, { status: 400 })
  }
  if (!['approved', 'denied', 'pending'].includes(status ?? '')) {
    return NextResponse.json({ error: 'status must be approved | denied | pending' }, { status: 400 })
  }

  const supabase = getSupabaseAdmin()
  const { error } = await supabase
    .from('beta_signups')
    .update({ status })
    .in('id', ids)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true, updated: ids.length })
}
