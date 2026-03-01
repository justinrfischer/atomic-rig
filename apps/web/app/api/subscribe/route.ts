/**
 * API Route: Subscribe
 *
 * POST /api/subscribe — Creates a Stripe Checkout session for Pro or Dev subscription.
 *
 * Body: { planId: 'pro' | 'dev' }
 *
 * The subscription_data.metadata carries userId so the webhook handler can
 * write the tier back to Clerk publicMetadata when the subscription is created/updated.
 */

import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { getSubscriptionPlan, type SubscriptionPlanId } from '@/lib/subscriptionManager'

function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error('STRIPE_SECRET_KEY is not set')
  }
  return new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: '2026-01-28.clover',
  })
}

const VALID_PLANS: SubscriptionPlanId[] = ['pro', 'dev']

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 }
      )
    }

    const { planId } = await request.json()

    if (!planId || !VALID_PLANS.includes(planId)) {
      return NextResponse.json(
        { success: false, error: 'Invalid plan. Must be "pro" or "dev".' },
        { status: 400 }
      )
    }

    const plan = getSubscriptionPlan(planId as SubscriptionPlanId)

    if (!plan.stripePriceId) {
      console.error(`[subscribe] Missing Stripe price ID for plan: ${planId}`)
      return NextResponse.json(
        { success: false, error: 'Subscription plan not configured' },
        { status: 500 }
      )
    }

    const stripe = getStripe()
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [
        {
          price: plan.stripePriceId,
          quantity: 1,
        },
      ],
      // CRITICAL: userId in subscription_data.metadata so the webhook can
      // resolve the Clerk user when subscription.created/updated fires.
      subscription_data: {
        metadata: {
          userId,
          planId,
        },
      },
      // Also on the session for belt-and-suspenders access
      metadata: {
        userId,
        planId,
        type: 'subscription',
      },
      success_url: `${appUrl}/upgrade?subscribed=${planId}`,
      cancel_url: `${appUrl}/upgrade?cancelled=true`,
    })

    return NextResponse.json({
      success: true,
      checkoutUrl: session.url,
    })
  } catch (error) {
    console.error('[subscribe API] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to create checkout session' },
      { status: 500 }
    )
  }
}
