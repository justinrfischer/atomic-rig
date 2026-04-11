/**
 * API Route: Clerk Webhook
 *
 * POST /api/webhooks/clerk — Handles Clerk webhook events.
 *
 * On user.created: if the new user's primary email matches an approved beta
 * signup, their Clerk publicMetadata.tier is automatically set to 'pro'.
 *
 * This endpoint must NOT be protected by Clerk auth — Clerk calls it directly.
 * Signature verification is handled via svix (bundled with @clerk/nextjs).
 *
 * Setup in Clerk Dashboard → Webhooks:
 *   URL: https://atomicrig.com/api/webhooks/clerk
 *   Events: user.created
 *   Copy the Signing Secret → CLERK_WEBHOOK_SECRET in env
 */

import { NextRequest, NextResponse } from 'next/server'
import { Webhook } from 'svix'
import { clerkClient } from '@clerk/nextjs/server'
import { sendEmail } from '@/lib/emailClient'
import { welcomeEmail } from '@/lib/emailTemplates'
import { seedStarterContent, getSupabaseAdmin } from '@/lib/seedStarterContent'

interface ClerkEmailAddress {
  email_address: string
  id: string
}

interface ClerkUserCreatedEvent {
  type: 'user.created'
  data: {
    id: string
    email_addresses: ClerkEmailAddress[]
    primary_email_address_id: string
    public_metadata: Record<string, unknown>
    first_name: string | null
    last_name: string | null
  }
}

export async function POST(request: NextRequest) {
  const webhookSecret = process.env.CLERK_WEBHOOK_SECRET
  if (!webhookSecret) {
    console.error('[clerk-webhook] CLERK_WEBHOOK_SECRET is not set')
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 })
  }

  // Read raw body for signature verification
  const body = await request.text()

  const svixId = request.headers.get('svix-id')
  const svixTimestamp = request.headers.get('svix-timestamp')
  const svixSignature = request.headers.get('svix-signature')

  if (!svixId || !svixTimestamp || !svixSignature) {
    return NextResponse.json({ error: 'Missing svix headers' }, { status: 400 })
  }

  let event: ClerkUserCreatedEvent
  try {
    const wh = new Webhook(webhookSecret)
    event = wh.verify(body, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    }) as ClerkUserCreatedEvent
  } catch (err) {
    console.error('[clerk-webhook] Signature verification failed:', err)
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
  }

  if (event.type !== 'user.created') {
    // Ignore unhandled event types
    return NextResponse.json({ received: true })
  }

  const { id: userId, email_addresses, primary_email_address_id, public_metadata, first_name } = event.data

  // Find primary email
  const primaryEmailObj = email_addresses.find((e) => e.id === primary_email_address_id)
  if (!primaryEmailObj) {
    return NextResponse.json({ received: true })
  }
  const email = primaryEmailObj.email_address.toLowerCase()

  // Check if this email has been approved in the beta waitlist
  const supabase = getSupabaseAdmin()
  const { data: signup } = await supabase
    .from('beta_signups')
    .select('status')
    .eq('email', email)
    .single()

  if (signup?.status === 'approved') {
    // Grant pro tier — preserve any existing metadata fields
    try {
      const clerk = await clerkClient()
      await clerk.users.updateUserMetadata(userId, {
        publicMetadata: { ...public_metadata, tier: 'beta' },
      })
      console.log(`[clerk-webhook] Granted beta tier to approved beta user ${email}`)
    } catch (err) {
      console.error(`[clerk-webhook] Failed to grant tier for ${email}:`, err)
    }
  }

  // Seed starter avatar + collections for every new user (fire-and-forget)
  seedStarterContent(userId, supabase).catch((err) =>
    console.error(`[clerk-webhook] Failed to seed starter content for ${userId}:`, err),
  )

  // Send welcome email (fire-and-forget)
  const name = first_name || email.split('@')[0]
  const { subject, html } = welcomeEmail({ name })
  sendEmail({ to: email, subject, html }).catch((err) =>
    console.error(`[clerk-webhook] Failed to send welcome email to ${email}:`, err),
  )

  return NextResponse.json({ received: true })
}
