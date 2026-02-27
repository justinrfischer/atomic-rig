import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { supabase } from '@/lib/supabase'

// GET /api/test-db - Test database connection (internal diagnostic; requires auth + debug flag)
export async function GET() {
  if (process.env.ENABLE_DEBUG_ROUTES !== 'true') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    // Test 1: Check connection
    const { data: connectionTest, error: connectionError } = await supabase
      .from('avatars')
      .select('count')
      .limit(1)

    if (connectionError) {
      console.error('Test DB connection error:', connectionError)
      return NextResponse.json({
        success: false,
        error: 'Connection test failed',
        test: 'connection'
      }, { status: 500 })
    }

    // Test 2: Check bit_library table
    const { data: bitsTest, error: bitsError } = await supabase
      .from('bit_library')
      .select('id, name')
      .limit(5)

    if (bitsError) {
      console.error('Test DB bit_library error:', bitsError)
      return NextResponse.json({
        success: false,
        error: 'bit_library test failed',
        test: 'bit_library'
      }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      message: 'Database connection successful',
      tests: {
        connection: '✅ Connected',
        avatars_table: '✅ Accessible',
        bit_library_table: '✅ Accessible',
        sample_bits_count: bitsTest?.length || 0
      }
    })
  } catch (error) {
    console.error('Test DB error:', error)
    return NextResponse.json({
      success: false,
      error: 'Internal server error'
    }, { status: 500 })
  }
}
