import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

// GET /api/test-db - Test database connection
export async function GET() {
  try {
    // Test 1: Check connection
    const { data: connectionTest, error: connectionError } = await supabase
      .from('avatars')
      .select('count')
      .limit(1)

    if (connectionError) {
      return NextResponse.json({
        success: false,
        error: connectionError.message,
        test: 'connection'
      }, { status: 500 })
    }

    // Test 2: Check bit_library table
    const { data: bitsTest, error: bitsError } = await supabase
      .from('bit_library')
      .select('id, name')
      .limit(5)

    if (bitsError) {
      return NextResponse.json({
        success: false,
        error: bitsError.message,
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
      error: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}
