import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { getSupabaseAdmin, getSupabaseAdminAny } from '@/lib/supabase'

function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set')
  return new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2026-02-25.clover' })
}

export async function POST(request: NextRequest) {
  const { userId } = await auth()
  if (!userId) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 })
  }

  let avatarId: string
  try {
    const body = await request.json()
    avatarId = body.avatarId
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 })
  }

  if (!avatarId || typeof avatarId !== 'string') {
    return NextResponse.json({ success: false, error: 'avatarId required' }, { status: 400 })
  }

  // Verify the user owns this avatar
  const supabase = getSupabaseAdmin()
  const { data: avatar } = await supabase
    .from('avatars')
    .select('id, user_id')
    .eq('id', avatarId)
    .eq('user_id', userId)
    .maybeSingle()

  if (!avatar) {
    return NextResponse.json({ success: false, error: 'Avatar not found' }, { status: 404 })
  }

  const stripe = getStripe()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

  let session: Stripe.Checkout.Session
  try {
    session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: 'Atomic Rig — One-Time Download',
              description: 'Single 2048px GLB export, personal use',
            },
            unit_amount: 500, // $5.00
          },
          quantity: 1,
        },
      ],
      metadata: {
        type: 'one_time_download',
        userId,
        avatarId,
      },
      success_url: `${appUrl}/editor?avatarId=${avatarId}&otd_session={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/editor?avatarId=${avatarId}`,
    })
  } catch (err) {
    console.error('[one-time-download POST] Stripe error:', err)
    return NextResponse.json({ success: false, error: 'Failed to create checkout session' }, { status: 500 })
  }

  return NextResponse.json({ success: true, checkoutUrl: session.url })
}

export async function PATCH() {
  const { userId } = await auth()
  if (!userId) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 })
  }

  const supabase = getSupabaseAdminAny()

  // Find the oldest pending credit for this user
  const { data: pending, error: fetchError } = await supabase
    .from('one_time_downloads')
    .select('id')
    .eq('user_id', userId)
    .eq('status', 'pending')
    .order('purchased_at', { ascending: true })
    .limit(1)
    .maybeSingle()

  if (fetchError) {
    console.error('[one-time-download PATCH]', fetchError)
    return NextResponse.json({ success: false, error: 'Failed to fetch credits' }, { status: 500 })
  }

  if (!pending) {
    return NextResponse.json({ success: false, error: 'No pending download credit found' }, { status: 404 })
  }

  const { error: updateError } = await supabase
    .from('one_time_downloads')
    .update({ status: 'consumed', consumed_at: new Date().toISOString() })
    .eq('id', pending.id)

  if (updateError) {
    console.error('[one-time-download PATCH] update error:', updateError)
    return NextResponse.json({ success: false, error: 'Failed to consume credit' }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}

export async function GET() {
  const { userId } = await auth()
  if (!userId) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 })
  }

  const supabase = getSupabaseAdmin()
  const { data, error } = await supabase
    .from('one_time_downloads' as any)
    .select('id, status')
    .eq('user_id', userId)

  if (error) {
    console.error('[one-time-download GET]', error)
    return NextResponse.json({ success: false, error: 'Failed to fetch downloads' }, { status: 500 })
  }

  const rows = (data as Array<{ id: string; status: string }>) ?? []
  return NextResponse.json({
    success: true,
    count: rows.length,
    hasPending: rows.some((r) => r.status === 'pending'),
  })
}
