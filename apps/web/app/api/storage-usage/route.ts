import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getStorageUsage } from '@/lib/storage'

// GET /api/storage-usage - Check current storage usage (requires auth)
export async function GET() {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const usage = await getStorageUsage()

    // Check if we should alert
    const shouldAlert = usage.isNearLimit
    const message = shouldAlert 
      ? `⚠️ WARNING: Storage at ${usage.percentUsed}% of free tier (${usage.totalSizeGB}GB / ${usage.maxStorageGB}GB). Consider migrating to Cloudflare R2.`
      : `✅ Storage usage: ${usage.percentUsed}% (${usage.totalSizeGB}GB / ${usage.maxStorageGB}GB)`

    return NextResponse.json({
      ...usage,
      alert: shouldAlert,
      message,
      recommendation: shouldAlert 
        ? 'Migrate to Cloudflare R2 for 10GB free storage and zero egress fees'
        : 'Storage usage is healthy'
    })
  } catch (error) {
    console.error('Storage usage check error:', error)
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Failed to check storage'
    }, { status: 500 })
  }
}
