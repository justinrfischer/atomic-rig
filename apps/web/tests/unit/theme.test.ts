import { describe, it, expect, beforeEach, vi } from 'vitest'

// We import after mocking so the module picks up our mocks
const mockMatchMedia = (matches: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

describe('getInitialTheme', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
  })

  it('returns stored value from localStorage when present', async () => {
    localStorage.setItem('ar-theme', 'dark')
    mockMatchMedia(false)
    const { getInitialTheme } = await import('../../lib/theme')
    expect(getInitialTheme()).toBe('dark')
  })

  it('returns light when localStorage has light', async () => {
    localStorage.setItem('ar-theme', 'light')
    mockMatchMedia(true)
    const { getInitialTheme } = await import('../../lib/theme')
    expect(getInitialTheme()).toBe('light')
  })

  it('falls back to dark when OS prefers dark and no localStorage value', async () => {
    mockMatchMedia(true)
    const { getInitialTheme } = await import('../../lib/theme')
    expect(getInitialTheme()).toBe('dark')
  })

  it('falls back to light when OS prefers light and no localStorage value', async () => {
    mockMatchMedia(false)
    const { getInitialTheme } = await import('../../lib/theme')
    expect(getInitialTheme()).toBe('light')
  })
})

describe('applyTheme', () => {
  it('sets data-theme attribute on documentElement', async () => {
    const { applyTheme } = await import('../../lib/theme')
    applyTheme('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    applyTheme('light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })
})
