/**
 * API Route: Initiate Marketplace Purchase
 *
 * POST /api/marketplace/listings/[id]/purchase
 *   — Creates a Stripe Checkout session for a one-time item purchase.
 *   — Returns { checkoutUrl } on success.
 *
 * Flow:
 *   1. Validate listing is active.
 *   2. Guard against duplicate purchases.
 *   3. Create Stripe Checkout in mode:'payment' with full metadata.
 *   4. Webhook (checkout.session.completed) fulfils the purchase.
 */

import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import Stripe from 'stripe'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import { getSessionTier } from '@/lib/auth'

function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY not set')
  return new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2026-02-25.clover' })
}

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId, sessionClaims } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { id: listingId } = await params
    const supabase = getSupabaseAdmin()

    // 1. Fetch listing — must be active
    const { data: listing, error: listingErr } = await supabase
      .from('marketplace_items')
      .select('id, title, price_usd, creator_id, preview_images, platform_commission_rate, status')
      .eq('id', listingId)
      .maybeSingle()

    if (listingErr) {
      console.error('[purchase] listing fetch error:', listingErr)
      return NextResponse.json({ error: 'Failed to fetch listing' }, { status: 500 })
    }
    if (!listing) {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 })
    }
    if (listing.status !== 'active') {
      return NextResponse.json({ error: 'Listing is not available for purchase' }, { status: 400 })
    }
    if (listing.creator_id === userId) {
      return NextResponse.json({ error: 'Cannot purchase your own listing' }, { status: 400 })
    }

    // 2. Guard against duplicate purchase
    const { data: existing } = await supabase
      .from('marketplace_purchases')
      .select('id')
      .eq('buyer_id', userId)
      .eq('item_id', listingId)
      .eq('payment_status', 'completed')
      .maybeSingle()

    if (existing) {
      return NextResponse.json({ error: 'You already own this item' }, { status: 409 })
    }

    // 3. Capture buyer's current subscription tier for license record
    const buyerTier = getSessionTier((sessionClaims as Record<string, unknown>) ?? {})

    // Calculate amounts (commission is stored as percentage, e.g. 30.00 = 30%)
    const priceUsd = Number(listing.price_usd)
    const commissionRate = Number(listing.platform_commission_rate ?? 30) / 100
    const platformFee = +(priceUsd * commissionRate).toFixed(2)
    const creatorPayout = +(priceUsd - platformFee).toFixed(2)

    // Stripe amounts are in cents
    const amountCents = Math.round(priceUsd * 100)

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    const stripe = getStripe()

    // 4. Create Checkout session
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: amountCents,
            product_data: {
              name: listing.title,
              images: listing.preview_images?.slice(0, 1) ?? [],
            },
          },
        },
      ],
      metadata: {
        type: 'marketplace_purchase',
        listingId,
        buyerId: userId,
        creatorId: listing.creator_id,
        priceUsd: String(priceUsd),
        platformFee: String(platformFee),
        creatorPayout: String(creatorPayout),
        subscriptionTier: buyerTier,
      },
      success_url: `${appUrl}/marketplace/${listingId}?purchased=1`,
      cancel_url: `${appUrl}/marketplace/${listingId}?cancelled=1`,
    })

    return NextResponse.json({ checkoutUrl: session.url })
  } catch (err) {
    console.error('[purchase] unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
