import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@clerk/nextjs/server', () => ({
  auth: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  getSupabaseAdmin: vi.fn(),
}))

vi.mock('@/lib/constants/bitLabels', () => ({
  labelsToPreferredJointTypes: vi.fn(() => ['mixamorig:Head']),
}))

import { auth } from '@clerk/nextjs/server'
import { getSupabaseAdmin } from '@/lib/supabase'

describe('PATCH /api/bits/[bitId] ownership', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('returns 403 when caller is not the bit owner', async () => {
    vi.mocked(auth).mockResolvedValue({ userId: 'user_other' } as any)

    const mockAdmin = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: 'bit_1', user_id: 'user_owner', name: 'My Bit', description: null, labels: {}, thumbnail_path: null, model_path: 'https://example.com/model.glb', preferred_joint_types: [] },
              error: null,
            }),
          }),
        }),
      }),
    }
    vi.mocked(getSupabaseAdmin).mockReturnValue(mockAdmin as any)

    const { PATCH } = await import('@/app/api/bits/[bitId]/route')
    const req = new Request('http://localhost/api/bits/bit_1', {
      method: 'PATCH',
      body: new FormData(),
    })
    const res = await PATCH(req as any, { params: Promise.resolve({ bitId: 'bit_1' }) })
    expect(res.status).toBe(403)
  })
})
