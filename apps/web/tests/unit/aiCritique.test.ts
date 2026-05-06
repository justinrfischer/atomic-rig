import { describe, it, expect } from 'vitest'
import { CRITIQUE_SYSTEM_PROMPT } from '@/lib/ai/critiquePrompt'

// Re-implement the parse logic here for isolation testing (same pattern as aiAssistant.test.ts)
function parseCritiqueResponse(text: string) {
  const cleaned = text.replace(/^```(?:json)?\n?/m, '').replace(/\n?```$/m, '').trim()
  const parsed = JSON.parse(cleaned)
  if (
    typeof parsed.quality_score !== 'number' ||
    !['material', 'structural', 'both', 'done'].includes(parsed.issue_type) ||
    typeof parsed.critique_text !== 'string' ||
    typeof parsed.scores?.coverage !== 'number'
  ) {
    throw new Error('Invalid critique response shape')
  }
  return parsed
}

function computeMadeProgress(qualityScore: number, previousScore: number | undefined): boolean {
  if (previousScore === undefined) return true
  return Math.round((qualityScore - previousScore) * 1000) / 1000 >= 0.1
}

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

describe('parseCritiqueResponse', () => {
  it('parses a valid done response', () => {
    const json = JSON.stringify({
      quality_score: 0.85,
      issue_type: 'done',
      critique_text: 'Avatar looks complete and matches the requested style.',
      scores: { coverage: 0.9, style_match: 0.85, color_coherence: 0.8, completeness: 0.85 },
    })
    const result = parseCritiqueResponse(json)
    expect(result.quality_score).toBe(0.85)
    expect(result.issue_type).toBe('done')
  })

  it('parses a material response with actions', () => {
    const json = JSON.stringify({
      quality_score: 0.6,
      issue_type: 'material',
      actions: [{ action: 'change_material', instanceId: 'inst-1', material: 'chrome' }],
      critique_text: 'Colors clash — switching to chrome.',
      scores: { coverage: 0.8, style_match: 0.75, color_coherence: 0.3, completeness: 0.75 },
    })
    const result = parseCritiqueResponse(json)
    expect(result.issue_type).toBe('material')
    expect(result.actions).toHaveLength(1)
    expect(result.actions[0].material).toBe('chrome')
  })

  it('strips markdown fences', () => {
    const json = '```json\n{"quality_score":0.5,"issue_type":"structural","critique_text":"Sparse.","scores":{"coverage":0.4,"style_match":0.5,"color_coherence":0.6,"completeness":0.5}}\n```'
    expect(() => parseCritiqueResponse(json)).not.toThrow()
  })

  it('throws on invalid shape', () => {
    expect(() => parseCritiqueResponse(JSON.stringify({ quality_score: 0.5 }))).toThrow('Invalid critique response shape')
  })
})

describe('computeMadeProgress', () => {
  it('returns true when no previousScore (first critique)', () => {
    expect(computeMadeProgress(0.6, undefined)).toBe(true)
  })

  it('returns true when score improves by >= 0.1', () => {
    expect(computeMadeProgress(0.7, 0.5)).toBe(true)
    expect(computeMadeProgress(0.7, 0.6)).toBe(true)
  })

  it('returns false when delta < 0.1', () => {
    expect(computeMadeProgress(0.65, 0.6)).toBe(false)
    expect(computeMadeProgress(0.6, 0.6)).toBe(false)
    expect(computeMadeProgress(0.59, 0.6)).toBe(false)
  })
})
