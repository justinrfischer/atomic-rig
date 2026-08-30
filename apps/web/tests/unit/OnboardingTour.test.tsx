import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React from 'react'

vi.mock('@clerk/nextjs', () => ({
  useUser: () => ({ isLoaded: true, user: null }),
}))

import OnboardingTour, { BITS_TOUR_STEPS, COLLECTIONS_TOUR_STEPS } from '@/components/editor/OnboardingTour'

function renderTour(overrides: {
  steps?: { target: string | null; title: string; body: string }[]
  tourId?: string
} = {}) {
  let start: () => void = () => {}
  render(
    React.createElement(OnboardingTour, {
      onRegisterStart: (fn: () => void) => { start = fn },
      ...overrides,
    })
  )
  return { start: () => act(() => { start() }) }
}

describe('OnboardingTour', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  it('renders nothing when not started', () => {
    renderTour()
    expect(screen.queryByRole('heading')).toBeNull()
  })

  it('shows step 1 title after start()', async () => {
    const { start } = renderTour()
    await start()
    expect(screen.getByText('Welcome to Atomic Rig! ⚛️')).toBeInTheDocument()
  })

  it('uses provided steps array instead of default', async () => {
    const customSteps = [
      { target: null, title: 'Custom Step 1', body: 'Body 1' },
      { target: null, title: 'Custom Step 2', body: 'Body 2' },
    ]
    const { start } = renderTour({ steps: customSteps })
    await start()
    expect(screen.getByText('Custom Step 1')).toBeInTheDocument()
  })

  it('saves to atomicrig_tour_complete for intro tourId', async () => {
    const user = userEvent.setup()
    const { start } = renderTour({ tourId: 'intro' })
    await start()
    await user.click(screen.getByText('Skip tour'))
    expect(localStorage.getItem('atomicrig_tour_complete')).toBe('1')
  })

  it('saves to atomicrig_tour_complete_bits for bits tourId', async () => {
    const user = userEvent.setup()
    const { start } = renderTour({ tourId: 'bits', steps: BITS_TOUR_STEPS })
    await start()
    await user.click(screen.getByText('Skip tour'))
    expect(localStorage.getItem('atomicrig_tour_complete_bits')).toBe('1')
  })

  it('saves to atomicrig_tour_complete_collections for collections tourId', async () => {
    const user = userEvent.setup()
    const { start } = renderTour({ tourId: 'collections', steps: COLLECTIONS_TOUR_STEPS })
    await start()
    await user.click(screen.getByText('Skip tour'))
    expect(localStorage.getItem('atomicrig_tour_complete_collections')).toBe('1')
  })

  it('BITS_TOUR_STEPS has 8 steps', () => {
    expect(BITS_TOUR_STEPS).toHaveLength(8)
  })

  it('COLLECTIONS_TOUR_STEPS has 6 steps', () => {
    expect(COLLECTIONS_TOUR_STEPS).toHaveLength(6)
  })
})
