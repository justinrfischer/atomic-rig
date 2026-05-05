import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function GET() {
  await requireAdminAuth()
  const supabase = getSupabaseAdmin()
  const { data, error } = await (supabase as any)
    .from('bit_label_registry')
    .select('id, category, value, is_predefined, is_approved, use_count, created_by, created_at')
    .order('category')
    .order('use_count', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ labels: data ?? [] })
}

export async function DELETE(request: NextRequest) {
  await requireAdminAuth()
  const { id } = await request.json()
  const supabase = getSupabaseAdmin()
  const { error } = await (supabase as any)
    .from('bit_label_registry')
    .delete()
    .eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

export async function PATCH(request: NextRequest) {
  await requireAdminAuth()
  const { id, is_approved } = await request.json()
  const supabase = getSupabaseAdmin()
  const { error } = await (supabase as any)
    .from('bit_label_registry')
    .update({ is_approved })
    .eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
