import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import { clerkClient } from '@clerk/nextjs/server'
import { sendEmail } from '@/lib/emailClient'
import { betaApprovedEmail, betaDeniedEmail } from '@/lib/emailTemplates'
import { seedStarterContent, getSupabaseAdmin as getSeedSupabaseAdmin } from '@/lib/seedStarterContent'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://atomicrig.com'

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

  // When approving: grant beta tier + seed content for ALL approved rows (idempotent),
  // but only send acceptance emails to newly-approved rows.
  let clerkResults: { email: string; found: boolean; tierSet: boolean; error?: string }[] = []
  if (status === 'approved') {
    const signups = before ?? []
    const newlyApproved = signups.filter((s: { id: string }) => previousStatusById[s.id] !== 'approved')
    const newlyApprovedEmails = new Set(
      newlyApproved.map((s: { email: string }) => s.email.trim().toLowerCase())
    )
    const clerk = await clerkClient()

    // signUpUrl: invitation URL for new users, null for existing users
    const signUpUrlByEmail = new Map<string, string | null>()

    const settled = await Promise.allSettled(
      signups.map(async ({ email }: { email: string }) => {
        const normalizedEmail = email.trim().toLowerCase()
        const result = await clerk.users.getUserList({ emailAddress: [normalizedEmail] })
        const user = result.data[0]

        if (user) {
          // Existing Clerk account — grant tier directly and seed content
          await clerk.users.updateUserMetadata(user.id, {
            publicMetadata: { ...user.publicMetadata, tier: 'beta' },
          })
          seedStarterContent(user.id, getSeedSupabaseAdmin()).catch((err) =>
            console.error(`[admin/beta-signups] Failed to seed starter content for ${user.id}:`, err),
          )
          signUpUrlByEmail.set(normalizedEmail, null)
          return { email, found: true, tierSet: true }
        }

        // No Clerk account yet — create an invitation for newly-approved users.
        // The invitation carries publicMetadata: { tier: 'beta' } so the tier is set
        // the moment they create their account, with no webhook matching needed.
        if (newlyApprovedEmails.has(normalizedEmail)) {
          const invitation = await clerk.invitations.createInvitation({
            emailAddress: normalizedEmail,
            publicMetadata: { tier: 'beta' },
            redirectUrl: `${APP_URL}/editor`,
            notify: false,
          })
          const inviteUrl = invitation.url ?? `${APP_URL}/sign-up`
          signUpUrlByEmail.set(normalizedEmail, inviteUrl)
          console.log(`[admin/beta-signups] Created Clerk invitation for ${email}`)
        } else {
          signUpUrlByEmail.set(normalizedEmail, null)
        }

        return { email, found: false, tierSet: true }
      }),
    )

    clerkResults = settled.map((r, i) => {
      const email = (signups[i] as { email: string }).email
      if (r.status === 'fulfilled') return r.value
      const errMsg = r.reason instanceof Error ? r.reason.message : String(r.reason)
      console.error(`[admin/beta-signups] Failed to set beta tier for ${email}:`, r.reason)
      return { email, found: false, tierSet: false, error: errMsg }
    })

    // Only email newly-approved users — avoids duplicate emails on re-approval
    if (newlyApproved.length > 0) {
      await Promise.allSettled(
        newlyApproved.map(async ({ name, email }: { name: string; email: string }) => {
          const signUpUrl = signUpUrlByEmail.get(email.trim().toLowerCase()) ?? undefined
          const { subject, html } = betaApprovedEmail({ name, signUpUrl })
          await sendEmail({ to: email, subject, html }).catch((err) =>
            console.error(`[admin/beta-signups] Failed to send approval email to ${email}:`, err),
          )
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

  return NextResponse.json({ success: true, updated: ids.length, clerkResults })
}
