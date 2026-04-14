import { redirect } from 'next/navigation'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import BetaSignupsClient from './BetaSignupsClient'

export const metadata = {
  title: 'Admin — Beta Signups',
}

export interface BetaSignupRow {
  id: string
  name: string
  email: string
  interest: string | null
  status: 'pending' | 'approved' | 'denied'
  ip_address: string | null
  created_at: string
}

async function fetchSignups(): Promise<{ signups: BetaSignupRow[]; fetchError: string | null }> {
  const supabase = getSupabaseAdmin()
  const { data, error } = await supabase
    .from('beta_signups')
    .select('id, name, email, interest, status, ip_address, created_at')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[admin/beta-signups] Failed to fetch signups:', error.message)
    return { signups: [], fetchError: error.message }
  }
  return { signups: (data ?? []) as BetaSignupRow[], fetchError: null }
}

export default async function AdminBetaSignupsPage() {
  const result = await requireAdminAuth()
  if (result instanceof Response) return redirect('/')

  const { signups, fetchError } = await fetchSignups()
  return <BetaSignupsClient signups={signups} fetchError={fetchError} />
}
