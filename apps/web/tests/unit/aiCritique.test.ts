import { describe, it, expect } from 'vitest'
import { CRITIQUE_SYSTEM_PROMPT } from '@/lib/ai/critiquePrompt'

describe('critique system prompt', () => {
  it('contains all four scoring dimensions', () => {
    expect(CRITIQUE_SYSTEM_PROMPT).toContain('coverage')
    expect(CRITIQUE_SYSTEM_PROMPT).toContain('style_match')
    expect(CRITIQUE_SYSTEM_PROMPT).toContain('color_coherence')
    expect(CRITIQUE_SYSTEM_PROMPT).toContain('completeness')
  })

  it('contains all valid issue_type values', () => {
    expect(CRITIQUE_SYSTEM_PROMPT).toContain('"material"')
    expect(CRITIQUE_SYSTEM_PROMPT).toContain('"structural"')
    expect(CRITIQUE_SYSTEM_PROMPT).toContain('"both"')
    expect(CRITIQUE_SYSTEM_PROMPT).toContain('"done"')
  })

  it('contains only real material preset IDs', () => {
    expect(CRITIQUE_SYSTEM_PROMPT).toContain('chrome')
    expect(CRITIQUE_SYSTEM_PROMPT).toContain('matte-black')
    expect(CRITIQUE_SYSTEM_PROMPT).toContain('neon-blue')
    expect(CRITIQUE_SYSTEM_PROMPT).not.toContain('brushed_steel_01')
    expect(CRITIQUE_SYSTEM_PROMPT).not.toContain('matte_black_metal_01')
  })

  it('does not contain timestamps or volatile data', () => {
    expect(CRITIQUE_SYSTEM_PROMPT).not.toMatch(/\d{4}-\d{2}-\d{2}/)
    expect(CRITIQUE_SYSTEM_PROMPT).not.toMatch(/user_\w+/)
  })

  it('is long enough to be worth caching (> 200 rough token estimate)', () => {
    const roughTokens = CRITIQUE_SYSTEM_PROMPT.length / 4
    expect(roughTokens).toBeGreaterThan(200)
  })
})
