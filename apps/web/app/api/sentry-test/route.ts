import { NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/adminAuth'

// GET /api/sentry-test - Test Sentry error reporting (admin only)
export async function GET() {
  const authResult = await requireAdminAuth()
  if (authResult instanceof NextResponse) return authResult

  try {
    // Intentionally throw an error to test Sentry
    throw new Error('This is a test error from Sentry integration test')
  } catch (error) {
    // Sentry will automatically capture this
    console.error('Test error captured:', error)

    return NextResponse.json({
      message: 'Test error thrown and captured by Sentry',
      error: error instanceof Error ? error.message : 'Unknown error',
      note: 'Check your Sentry dashboard to see if this error was reported'
    }, { status: 500 })
  }
}
