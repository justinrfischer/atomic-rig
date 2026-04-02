import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import { clerkClient } from '@clerk/nextjs/server'
import { sendEmail } from '@/lib/emailClient'
import { betaApprovedEmail, betaDeniedEmail } from '@/lib/emailTemplates'
import { seedStarterContent, getSupabaseAdmin as getSeedSupabaseAdmin } from '@/lib/seedStarterContent'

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

  // Fetch current statuses BEFORE updating so we can tell which were already approved/denied
  const { data: before } = await supabase
    .from('beta_signups')
    .select('id, name, email, status')
    .in('id', ids)
  const previousStatusById = Object.fromEntries(
    (before ?? []).map((s: { id: string; status: string }) => [s.id, s.status])
  )

  const { error } = await supabase
    .from('beta_signups')
    .update({ status })
    .in('id', ids)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // When approving: send acceptance emails and grant beta tier in Clerk
  if (status === 'approved') {
    const signups = before ?? []
    // Only act on rows that weren't already approved — avoids duplicate emails on re-save
    const newlyApproved = signups.filter((s: { id: string }) => previousStatusById[s.id] !== 'approved')

    if (newlyApproved.length > 0) {
      const clerk = await clerkClient()

      await Promise.allSettled(
        newlyApproved.map(async ({ name, email }: { name: string; email: string }) => {
          // 1. Send acceptance email
          const { subject, html } = betaApprovedEmail({ name })
          await sendEmail({ to: email, subject, html }).catch((err) =>
            console.error(`[admin/beta-signups] Failed to send approval email to ${email}:`, err),
          )

          // 2. Grant beta tier and seed starter content if a Clerk account exists for this email
          try {
            const result = await clerk.users.getUserList({ emailAddress: [email] })
            const user = result.data[0]
            if (user) {
              await clerk.users.updateUserMetadata(user.id, {
                publicMetadata: { ...user.publicMetadata, tier: 'beta' },
              })
              // Seed starter avatars + collections — the user.created webhook ran before approval,
              // so this is the first chance to give them their starter content.
              seedStarterContent(user.id, getSeedSupabaseAdmin()).catch((err) =>
                console.error(`[admin/beta-signups] Failed to seed starter content for ${user.id}:`, err),
              )
            }
          } catch (err) {
            console.error(`[admin/beta-signups] Failed to set beta tier for ${email}:`, err)
          }
        }),
      )
    }
  }

  // When denying: send rejection notification (only to newly denied rows)
  if (status === 'denied') {
    const newlyDenied = (before ?? []).filter((s: { id: string }) => previousStatusById[s.id] !== 'denied')

    if (newlyDenied.length > 0) {
      await Promise.allSettled(
        newlyDenied.map(async ({ name, email }: { name: string; email: string }) => {
          const { subject, html } = betaDeniedEmail({ name })
          await sendEmail({ to: email, subject, html }).catch((err) =>
            console.error(`[admin/beta-signups] Failed to send denial email to ${email}:`, err),
          )
        }),
      )
    }
  }

  return NextResponse.json({ success: true, updated: ids.length })
}
