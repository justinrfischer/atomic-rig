import { redirect } from 'next/navigation'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdmin } from '@/lib/supabase'
import FeedbackClient from './FeedbackClient'

export const metadata = {
  title: 'Admin — Feedback',
}

export interface FeedbackRow {
  id: string
  user_id: string
  category: 'bug' | 'feature' | 'design' | 'general'
  rating: number | null
  message: string
  page: string | null
  created_at: string
}

async function fetchFeedback(): Promise<FeedbackRow[]> {
  const supabase = getSupabaseAdmin()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from('feedback') as any)
    .select('id, user_id, category, rating, message, page, created_at')
    .order('created_at', { ascending: false })
    .limit(500)

  if (error || !data) return []
  return data as FeedbackRow[]
}

export default async function AdminFeedbackPage() {
  const result = await requireAdminAuth()
  if (result instanceof Response) return redirect('/')

  const feedback = await fetchFeedback()
  return <FeedbackClient feedback={feedback} />
}
