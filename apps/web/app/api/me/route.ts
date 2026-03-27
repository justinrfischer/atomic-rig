import { NextRequest, NextResponse } from 'next/server'
import { getAuthenticatedUserId } from '@/lib/apiAuth'

/** GET /api/me — returns the resolved userId for the current auth context */
export async function GET(request: NextRequest) {
  const userId = await getAuthenticatedUserId(request)
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json({ userId })
}
