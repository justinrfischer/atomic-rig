/**
 * API Route: Purchase Credits
 * 
 * POST /api/purchase-credits — Creates a Stripe Checkout session for credit packs.
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { getCreditPack, type CreditPackId } from '@/lib/creditManager'

function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error('STRIPE_SECRET_KEY is not set')
  }
  return new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: '2026-01-28.clover',
  })
}

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' },
        { status: 401 }
      )
    }

    const { packId } = await request.json()

    if (!packId || !['starter', 'recommended', 'pro'].includes(packId)) {
      return NextResponse.json(
        { success: false, error: 'Invalid credit pack' },
        { status: 400 }
      )
    }

    const pack = getCreditPack(packId as CreditPackId)
    if (!pack) {
      return NextResponse.json(
        { success: false, error: 'Credit pack not found' },
        { status: 404 }
      )
    }

    // Initialize Stripe at runtime
    const stripe = getStripe()

    // Create Stripe Checkout session
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: `Atomic Rig ${pack.name}`,
              description: `${pack.credits} 3D generation credits`,
            },
            unit_amount: Math.round(pack.priceUsd * 100), // cents
          },
          quantity: 1,
        },
      ],
      metadata: {
        userId,
        packId,
        credits: String(pack.credits),
      },
      success_url: `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}?credits=purchased`,
      cancel_url: `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}?credits=cancelled`,
    })

    return NextResponse.json({
      success: true,
      checkoutUrl: session.url,
    })
  } catch (error) {
    console.error('[purchase-credits API] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to create checkout session' },
      { status: 500 }
    )
  }
}
