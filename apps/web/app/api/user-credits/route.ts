/**
 * API Route: User Credits
 * 
 * GET /api/user-credits — Returns the current user's credit balance.
 * Creates a new record with free trial if the user doesn't have one yet.
 */

import { auth } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { RATE_LIMITS } from '@/lib/creditManager'

export async function GET() {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Human, your login session expired. This typically happens after the browser has been open for a while. Refresh and try again.' },
        { status: 401 }
      )
    }

    const supabaseAdmin = getSupabaseAdmin()

    // Get or create user credits
    const { data: credits, error } = await supabaseAdmin
      .from('user_credits' as any)
      .select('remaining, total_purchased, free_trial_used')
      .eq('user_id', userId)
      .single()

    if (error && error.code === 'PGRST116') {
      // Row not found — user has no credit record yet
      // Grant free trial automatically
      const { data: trialResult } = await supabaseAdmin
        .rpc('grant_free_trial' as any, { p_user_id: userId } as any)

      const granted = (trialResult as any)?.success ? RATE_LIMITS.FREE_TRIAL_CREDITS : 0

      return NextResponse.json({
        success: true,
        remaining: granted,
        totalPurchased: 0,
        freeTrialUsed: true,
      })
    }

    if (error && error.code === 'PGRST205') {
      // Table doesn't exist yet — migration hasn't been run
      console.warn('[user-credits API] Table not found — run supabase_image_to_3d_migration.sql')
      return NextResponse.json({
        success: true,
        remaining: 0,
        totalPurchased: 0,
        freeTrialUsed: false,
      })
    }

    if (error) {
      console.error('[user-credits API] Error:', error)
      return NextResponse.json(
        { success: false, error: 'Failed to fetch credits' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      remaining: (credits as any).remaining,
      totalPurchased: (credits as any).total_purchased,
      freeTrialUsed: (credits as any).free_trial_used,
    })
  } catch (error) {
    console.error('[user-credits API] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
