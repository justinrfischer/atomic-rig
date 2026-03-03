/**
 * API Route: Admin — Moderate Marketplace Listing
 *
 * PATCH /api/admin/marketplace/listings/[id]
 *   — Admin only (publicMetadata.role === 'admin')
 *   — Approve or reject a pending listing; sends creator email notification.
 */

import { NextRequest, NextResponse } from 'next/server'
import { clerkClient } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import { requireAdminAuth } from '@/lib/adminAuth'
import { sendEmail } from '@/lib/emailClient'
import { listingApprovedEmail, listingRejectedEmail } from '@/lib/emailTemplates'
import type { AdminModerationRequest } from '@/lib/types/marketplace'

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Admin gate
    const authResult = await requireAdminAuth()
    if (authResult instanceof NextResponse) return authResult
    const { userId: adminId } = authResult

    const { id } = await params
    const body: AdminModerationRequest = await request.json()
    const { action, rejectionReason } = body

    if (!action || !['approve', 'reject'].includes(action)) {
      return NextResponse.json({ error: 'action must be "approve" or "reject"' }, { status: 400 })
    }
    if (action === 'reject' && !rejectionReason?.trim()) {
      return NextResponse.json({ error: 'rejectionReason is required when rejecting' }, { status: 400 })
    }

    const supabase = getSupabaseAdmin()

    // Fetch the listing (need creator_id and title for email)
    const { data: listing, error: fetchError } = await supabase
      .from('marketplace_items')
      .select('id, title, creator_id, status')
      .eq('id', id)
      .maybeSingle()

    if (fetchError || !listing) {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 })
    }

    // Apply moderation action
    const updatePayload =
      action === 'approve'
        ? { status: 'active', approved_at: new Date().toISOString(), rejection_reason: null }
        : { status: 'rejected', rejection_reason: rejectionReason }

    const { error: updateError } = await supabase
      .from('marketplace_items')
      .update(updatePayload)
      .eq('id', id)

    if (updateError) {
      console.error('[admin/marketplace] Update error:', updateError)
      return NextResponse.json({ error: 'Failed to update listing' }, { status: 500 })
    }

    // Send email notification to creator (non-blocking)
    try {
      const client = await clerkClient()
      const creator = await client.users.getUser(listing.creator_id)
      const creatorEmail = creator.emailAddresses[0]?.emailAddress
      const creatorName = creator.fullName ?? creator.username ?? 'Creator'

      if (creatorEmail) {
        if (action === 'approve') {
          const { subject, html } = listingApprovedEmail({
            creatorName,
            listingTitle: listing.title,
            listingId: listing.id,
          })
          await sendEmail({ to: creatorEmail, subject, html })
        } else {
          const { subject, html } = listingRejectedEmail({
            creatorName,
            listingTitle: listing.title,
            listingId: listing.id,
            rejectionReason: rejectionReason!,
          })
          await sendEmail({ to: creatorEmail, subject, html })
        }
      }
    } catch (emailErr) {
      // Email failure is non-fatal; log and continue
      console.warn('[admin/marketplace] Email notification failed:', emailErr)
    }

    console.log(
      `[admin/marketplace] Admin ${adminId} ${action}d listing ${id}` +
        (action === 'reject' ? ` — reason: ${rejectionReason}` : '')
    )

    return NextResponse.json({ success: true, action, listingId: id })
  } catch (err) {
    console.error('[admin/marketplace] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
