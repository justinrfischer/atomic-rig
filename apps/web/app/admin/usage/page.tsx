import { redirect } from 'next/navigation'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdmin } from '@/lib/supabase'
import { buildDailySeries, type DayEntry } from '@/lib/adminUsageData'
import UsageClient from './UsageClient'

export const metadata = { title: 'Admin — Usage' }

const DAYS = 30

export interface UsageData {
  avatars: DayEntry[]
  collections: DayEntry[]
  bits: DayEntry[]
}

async function fetchUsageData(): Promise<UsageData> {
  const supabase = getSupabaseAdmin()
  const since = new Date()
  since.setDate(since.getDate() - (DAYS - 1))
  since.setHours(0, 0, 0, 0)
  const sinceIso = since.toISOString()

  const [avatarsRes, collectionsRes, bitsRes] = await Promise.all([
    (supabase as any)
      .from('avatars')
      .select('created_at')
      .eq('is_starter', false)
      .gte('created_at', sinceIso),
    (supabase as any)
      .from('bit_collections')
      .select('created_at')
      .not('user_id', 'is', null)
      .gte('created_at', sinceIso),
    (supabase as any)
      .from('bits')
      .select('upload_date')
      .not('user_id', 'is', null)
      .gte('upload_date', sinceIso),
  ])

  if (avatarsRes.error) console.error('[admin/usage] avatars query failed:', avatarsRes.error)
  if (collectionsRes.error) console.error('[admin/usage] collections query failed:', collectionsRes.error)
  if (bitsRes.error) console.error('[admin/usage] bits query failed:', bitsRes.error)

  const avatarDates: string[] = (avatarsRes.data ?? []).map((r: any) => r.created_at)
  const collectionDates: string[] = (collectionsRes.data ?? []).map((r: any) => r.created_at)
  const bitDates: string[] = (bitsRes.data ?? []).map((r: any) => r.upload_date)

  return {
    avatars: buildDailySeries(avatarDates, DAYS),
    collections: buildDailySeries(collectionDates, DAYS),
    bits: buildDailySeries(bitDates, DAYS),
  }
}

export default async function AdminUsagePage() {
  const result = await requireAdminAuth()
  if (result instanceof Response) return redirect('/')

  const data = await fetchUsageData()
  return <UsageClient data={data} />
}
