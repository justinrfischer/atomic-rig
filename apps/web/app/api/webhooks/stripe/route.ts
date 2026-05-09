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
import { clerkClient } from '@clerk/nextjs/server'
import { getSupabaseAdmin, getSupabaseAdminAny } from '@/lib/supabase'
import { getTierFromPriceId } from '@/lib/subscriptionManager'
import { sendEmail } from '@/lib/emailClient'
import { purchaseBuyerEmail, purchaseCreatorEmail, subscriptionConfirmationEmail } from '@/lib/emailTemplates'

function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error('STRIPE_SECRET_KEY is not set')
  }
  return new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: '2026-02-25.clover',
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

        // ── One-time download ──────────────────────────────────────────────
        if (session.metadata?.type === 'one_time_download') {
          const { userId, avatarId } = session.metadata

          if (!userId) {
            console.error('[stripe-webhook] one_time_download missing userId:', session.metadata)
            break
          }

          const supabaseAdmin = getSupabaseAdminAny()
          const { error: insertErr } = await supabaseAdmin
            .from('one_time_downloads' as any)
            .insert({
              user_id: userId,
              avatar_id: avatarId || null,
              stripe_session_id: session.id,
              status: 'pending',
            })

          if (insertErr) {
            if (insertErr.code === '23505') {
              console.log('[stripe-webhook] one_time_download already processed:', session.id)
            } else {
              console.error('[stripe-webhook] Failed to record one_time_download:', insertErr)
            }
          } else {
            console.log(`[stripe-webhook] one_time_download recorded for user ${userId}, avatar ${avatarId}`)
          }
          break
        }

        // ── Marketplace purchase ─────────────────────────────────────────────
        if (session.metadata?.type === 'marketplace_purchase') {
          const { listingId, buyerId, creatorId, priceUsd, platformFee, creatorPayout, subscriptionTier } =
            session.metadata

          if (!listingId || !buyerId || !creatorId) {
            console.error('[stripe-webhook] marketplace_purchase missing metadata:', session.metadata)
            break
          }

          const supabaseAdmin = getSupabaseAdminAny()
          const paymentIntentId = session.payment_intent as string | null

          // Insert purchase record — stripe_payment_intent_id has UNIQUE constraint
          // so a duplicate insert will return error code 23505 (idempotency guard)
          const { error: insertErr } = await supabaseAdmin
            .from('marketplace_purchases')
            .insert({
              item_id: listingId,
              buyer_id: buyerId,
              creator_id: creatorId,
              price_paid: parseFloat(priceUsd),
              platform_fee: parseFloat(platformFee),
              creator_payout: parseFloat(creatorPayout),
              stripe_payment_intent_id: paymentIntentId,
              payment_status: 'completed',
              subscription_tier_at_purchase: subscriptionTier ?? 'free',
              purchased_at: new Date().toISOString(),
            } as any)

          if (insertErr) {
            if (insertErr.code === '23505') {
              console.log('[stripe-webhook] Marketplace purchase already processed:', session.id)
            } else {
              console.error('[stripe-webhook] Failed to insert marketplace purchase:', insertErr)
            }
            break
          }

          // Increment listing stats (read-modify-write; acceptable at MVP scale)
          const price = parseFloat(priceUsd)
          const { data: itemData } = await supabaseAdmin
            .from('marketplace_items')
            .select('purchase_count, total_revenue, title')
            .eq('id', listingId)
            .maybeSingle()

          if (itemData) {
            await supabaseAdmin
              .from('marketplace_items')
              .update({
                purchase_count: itemData.purchase_count + 1,
                total_revenue: Number(itemData.total_revenue) + price,
              })
              .eq('id', listingId)
          }

          // Increment creator stats (best-effort)
          const payout = parseFloat(creatorPayout)
          const { data: creatorData } = await supabaseAdmin
            .from('creator_accounts')
            .select('total_sales, total_revenue, pending_payout')
            .eq('user_id', creatorId)
            .maybeSingle()

          if (creatorData) {
            await supabaseAdmin
              .from('creator_accounts')
              .update({
                total_sales: creatorData.total_sales + 1,
                total_revenue: Number(creatorData.total_revenue) + payout,
                pending_payout: Number(creatorData.pending_payout) + payout,
              })
              .eq('user_id', creatorId)
          }

          // Send purchase confirmation emails (fire-and-forget)
          try {
            const clerk = await clerkClient()
            const listingTitle = (itemData as any)?.title ?? 'a listing'
            const price = parseFloat(priceUsd)
            const payout = parseFloat(creatorPayout)

            const [buyerResult, creatorResult] = await Promise.allSettled([
              clerk.users.getUser(buyerId),
              clerk.users.getUser(creatorId),
            ])

            if (buyerResult.status === 'fulfilled') {
              const buyer = buyerResult.value
              const buyerEmail = buyer.emailAddresses.find((e) => e.id === buyer.primaryEmailAddressId)
                ?.emailAddress
              const buyerName = buyer.firstName || buyerEmail?.split('@')[0] || 'there'
              if (buyerEmail) {
                const { subject, html } = purchaseBuyerEmail({ buyerName, listingTitle, listingId, priceUsd: price })
                sendEmail({ to: buyerEmail, subject, html }).catch((err) =>
                  console.error('[stripe-webhook] Failed to send buyer email:', err),
                )
              }
            }

            if (creatorResult.status === 'fulfilled') {
              const creator = creatorResult.value
              const creatorEmail = creator.emailAddresses.find((e) => e.id === creator.primaryEmailAddressId)
                ?.emailAddress
              const creatorName = creator.firstName || creatorEmail?.split('@')[0] || 'there'
              if (creatorEmail) {
                const { subject, html } = purchaseCreatorEmail({ creatorName, listingTitle, priceUsd: price, payoutUsd: payout })
                sendEmail({ to: creatorEmail, subject, html }).catch((err) =>
                  console.error('[stripe-webhook] Failed to send creator sale email:', err),
                )
              }
            }
          } catch (err) {
            console.error('[stripe-webhook] Failed to send purchase emails:', err)
          }

          console.log(
            `[stripe-webhook] Marketplace purchase fulfilled: listing ${listingId} → buyer ${buyerId}`
          )
          break
        }

        // ── Credits purchase ─────────────────────────────────────────────────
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
        const { error: creditError } = await supabaseAdmin
          .rpc('add_purchased_credits' as any, {
            p_user_id: userId,
            p_credits: credits,
          } as any)

        if (creditError) {
          console.error('[stripe-webhook] Failed to add credits:', creditError)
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

      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const sub = event.data.object as Stripe.Subscription
        const priceId = sub.items.data[0]?.price.id
        const subUserId = sub.metadata?.userId

        if (!subUserId) {
          console.error('[stripe-webhook] Subscription missing userId in metadata:', sub.id)
          break
        }

        const tier = getTierFromPriceId(priceId)
        const client = await clerkClient()
        await client.users.updateUserMetadata(subUserId, {
          publicMetadata: {
            tier,
            stripeSubscriptionId: sub.id,
            stripeCustomerId: sub.customer as string,
          },
        })
        console.log(`[stripe-webhook] Set tier=${tier} for user ${subUserId} (sub: ${sub.id})`)

        // Send confirmation email only on new subscriptions, not renewals/updates
        if (event.type === 'customer.subscription.created' && (tier === 'pro' || tier === 'dev')) {
          try {
            const clerkUser = await client.users.getUser(subUserId)
            const email = clerkUser.emailAddresses.find(
              (e) => e.id === clerkUser.primaryEmailAddressId
            )?.emailAddress
            const name = clerkUser.firstName || email?.split('@')[0] || 'there'
            if (email) {
              const { subject, html } = subscriptionConfirmationEmail({ name, tier })
              sendEmail({ to: email, subject, html }).catch((err) =>
                console.error('[stripe-webhook] Failed to send subscription confirmation:', err),
              )
            }
          } catch (err) {
            console.error('[stripe-webhook] Failed to fetch user for confirmation email:', err)
          }
        }
        break
      }

      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription
        const subUserId = sub.metadata?.userId

        if (!subUserId) {
          console.error('[stripe-webhook] Subscription deletion missing userId in metadata:', sub.id)
          break
        }

        const client = await clerkClient()
        await client.users.updateUserMetadata(subUserId, {
          publicMetadata: {
            tier: 'free',
            stripeSubscriptionId: null,
          },
        })
        console.log(`[stripe-webhook] Downgraded user ${subUserId} to free (sub deleted: ${sub.id})`)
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
