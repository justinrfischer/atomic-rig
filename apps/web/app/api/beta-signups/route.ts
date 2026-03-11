import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

function getSupabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  )
}

export async function POST(req: NextRequest) {
  // Parse body
  let body: { name?: unknown; email?: unknown; interest?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
  }

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const interest = typeof body.interest === 'string' ? body.interest.trim() : null

  // Validate required fields
  if (!name) return NextResponse.json({ error: 'Name is required.' }, { status: 400 })
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'A valid email is required.' }, { status: 400 })
  }

  // Insert into Supabase
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'unknown'
  const supabase = getSupabaseAdmin()
  const { error } = await supabase.from('beta_signups').insert({
    name,
    email,
    interest: interest || null,
    ip_address: ip === 'unknown' ? null : ip,
  })

  if (error) {
    if (error.code === '23505') {
      // Unique violation on email
      return NextResponse.json(
        { error: "You're already on the list! We'll be in touch." },
        { status: 409 },
      )
    }
    console.error('[beta-signups] Supabase insert error:', error)
    return NextResponse.json({ error: 'Failed to save signup. Please try again.' }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
