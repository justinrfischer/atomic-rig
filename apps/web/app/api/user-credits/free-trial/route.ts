/**
 * API Route: Free Trial Credits
 * 
 * POST /api/user-credits/free-trial — Grants free trial credits to a user.
 */

import { auth } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function POST() {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' },
        { status: 401 }
      )
    }

    const supabaseAdmin = getSupabaseAdmin()

    const { data: result, error } = await supabaseAdmin
      .rpc('grant_free_trial' as any, { p_user_id: userId } as any)

    if (error) {
      console.error('[free-trial API] RPC error:', error)
      return NextResponse.json(
        { success: false, error: 'Failed to grant trial' },
        { status: 500 }
      )
    }

    if (!(result as any)?.success) {
      return NextResponse.json(
        { success: false, error: (result as any)?.reason || 'Trial already claimed' },
        { status: 409 }
      )
    }

    return NextResponse.json({
      success: true,
      creditsGranted: (result as any).credits_granted,
    })
  } catch (error) {
    console.error('[free-trial API] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
