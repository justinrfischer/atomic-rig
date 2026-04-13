import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import { sendEmail } from '@/lib/emailClient'
import { betaMigrationEmail } from '@/lib/emailTemplates'

// POST /api/admin/beta-signups/send-migration-email — send the beta migration outreach email
export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth()
  if (auth instanceof NextResponse) return auth

  let body: { ids?: string[] }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }

  const { ids } = body
  if (!Array.isArray(ids) || ids.length === 0) {
    return NextResponse.json({ error: 'ids[] required' }, { status: 400 })
  }

  const supabase = getSupabaseAdmin()
  const { data: signups, error } = await supabase
    .from('beta_signups')
    .select('name, email')
    .in('id', ids)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!signups || signups.length === 0) {
    return NextResponse.json({ error: 'No signups found for given ids' }, { status: 404 })
  }

  const results = await Promise.allSettled(
    signups.map(async ({ name, email }: { name: string; email: string }) => {
      const { subject, html } = betaMigrationEmail({ name })
      await sendEmail({ to: email, subject, html }, { throwOnError: true })
    }),
  )

  const failed = results.filter((r) => r.status === 'rejected').length
  const sent = results.length - failed

  const errors: string[] = []
  if (failed > 0) {
    results.forEach((r, i) => {
      if (r.status === 'rejected') {
        const msg = r.reason instanceof Error ? r.reason.message : String(r.reason)
        console.error(`[admin/beta-signups/send-migration-email] failed for signup[${i}]: ${msg}`)
        errors.push(msg)
      }
    })
  }

  return NextResponse.json({ success: true, sent, failed, errors })
}
