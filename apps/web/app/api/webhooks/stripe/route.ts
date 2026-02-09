/**
 * API Route: Stripe Webhook
 * 
 * POST /api/webhooks/stripe — Handles Stripe webhook events.
 * Fulfills credit purchases on successful payment.
 * 
 * This endpoint must NOT be protected by Clerk auth — Stripe calls it directly.
 */

import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { getSupabaseAdmin } from '@/lib/supabase'

function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error('STRIPE_SECRET_KEY is not set')
  }
  return new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: '2026-01-28.clover',
  })
}

function getWebhookSecret() {
  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    throw new Error('STRIPE_WEBHOOK_SECRET is not set')
  }
  return process.env.STRIPE_WEBHOOK_SECRET
}

export async function POST(request: NextRequest) {
  try {
    const stripe = getStripe()
    const webhookSecret = getWebhookSecret()

    const body = await request.text()
    const signature = request.headers.get('stripe-signature')

    if (!signature) {
      return NextResponse.json(
        { error: 'Missing stripe-signature header' },
        { status: 400 }
      )
    }

    let event: Stripe.Event

    try {
      event = stripe.webhooks.constructEvent(body, signature, webhookSecret)
    } catch (err) {
      console.error('[stripe-webhook] Signature verification failed:', err)
      return NextResponse.json(
        { error: 'Invalid signature' },
        { status: 400 }
      )
    }

    // Handle the event
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session

        const userId = session.metadata?.userId
        const packId = session.metadata?.packId
        const credits = parseInt(session.metadata?.credits || '0', 10)

        if (!userId || !credits) {
          console.error('[stripe-webhook] Missing metadata:', session.metadata)
          return NextResponse.json({ received: true })
        }

        const supabaseAdmin = getSupabaseAdmin()

        // Idempotency: check if this session was already processed
        const { data: existing } = await supabaseAdmin
          .from('credit_purchases' as any)
          .select('id')
          .eq('stripe_session_id', session.id)
          .single()

        if (existing) {
          console.log('[stripe-webhook] Session already processed:', session.id)
          return NextResponse.json({ received: true })
        }

        // Add credits atomically
        const { data: creditResult, error: creditError } = await supabaseAdmin
          .rpc('add_purchased_credits' as any, {
            p_user_id: userId,
            p_credits: credits,
          } as any)

        if (creditError) {
          console.error('[stripe-webhook] Failed to add credits:', creditError)
          // Don't return 500 — Stripe would retry. Log for manual resolution.
        }

        // Record the purchase
        const { error: purchaseError } = await supabaseAdmin
          .from('credit_purchases' as any)
          .insert({
            user_id: userId,
            amount_usd: (session.amount_total || 0) / 100,
            credits_purchased: credits,
            stripe_payment_id: session.payment_intent as string,
            stripe_session_id: session.id,
            status: 'completed',
          } as any)

        if (purchaseError) {
          console.error('[stripe-webhook] Failed to record purchase:', purchaseError)
        }

        console.log(`[stripe-webhook] Granted ${credits} credits to user ${userId} (pack: ${packId})`)
        break
      }

      default:
        // Unhandled event type — acknowledge receipt
        break
    }

    return NextResponse.json({ received: true })
  } catch (error) {
    // Return 200 to prevent Stripe from retrying on persistent handler errors
    // (Stripe retries 5xx responses for up to 3 days which could cause duplicate processing)
    console.error('[stripe-webhook] Error processing event:', error)
    return NextResponse.json(
      { received: true, error: 'Handler error logged' },
      { status: 200 }
    )
  }
}
