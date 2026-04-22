import { describe, it, expect } from 'vitest'
import { AVATAR_ASSISTANT_SYSTEM_PROMPT } from '@/lib/ai/assistantPrompt'

// Test the response parser in isolation by re-implementing its logic here.
// The actual parser lives in assistantProvider.ts but is an internal function.
function parseAssistantResponse(text: string) {
  const cleaned = text.replace(/^```(?:json)?\n?/m, '').replace(/\n?```$/m, '').trim()
  const parsed = JSON.parse(cleaned)
  if (!Array.isArray(parsed.actions) || typeof parsed.explanation !== 'string') {
    throw new Error('Invalid assistant response shape')
  }
  return parsed
}

describe('assistant system prompt', () => {
  it('contains all required bone names', () => {
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).toContain('Hips')
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).toContain('LeftArm')
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).toContain('RightLeg')
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).toContain('Head')
  })

  it('contains real material preset IDs from MaterialPresets', () => {
    // These must match the actual preset IDs in lib/materials.ts exactly.
    // Invalid IDs silently fall back to default gray via presetToChannels.
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).toContain('chrome')
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).toContain('matte-black')
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).toContain('glossy-red')
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).toContain('neon-blue')
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).toContain('safety-yellow')
    // Reject old fake names that silently fell back to gray
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).not.toContain('brushed_steel_01')
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).not.toContain('matte_black_metal_01')
  })

  it('does not contain timestamps or volatile data', () => {
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).not.toMatch(/\d{4}-\d{2}-\d{2}/)
    expect(AVATAR_ASSISTANT_SYSTEM_PROMPT).not.toMatch(/user_\w+/)
  })

  it('is long enough to cache (> 200 rough token estimate)', () => {
    // Rough token estimate: ~4 chars per token
    const roughTokens = AVATAR_ASSISTANT_SYSTEM_PROMPT.length / 4
    expect(roughTokens).toBeGreaterThan(200)
  })
})

describe('response parser', () => {
  it('parses a valid build response', () => {
    const json = JSON.stringify({
      actions: [
        { action: 'add_bit', bitId: 'helmet-01', boneName: 'Head', material: 'brushed_steel_01' },
        { action: 'add_bit', bitId: 'chest-plate-01', boneName: 'Spine2' },
      ],
      explanation: 'Built a warrior robot with helmet and chest plate.',
    })
    const result = parseAssistantResponse(json)
    expect(result.actions).toHaveLength(2)
    expect(result.actions[0].action).toBe('add_bit')
    expect(result.explanation).toContain('warrior')
  })

  it('parses a bulk change response', () => {
    const json = JSON.stringify({
      actions: [
        { action: 'change_material', instanceId: 'inst-123', material: 'matte_black_metal_01' },
        { action: 'change_material', instanceId: 'inst-456', material: 'matte_black_metal_01' },
      ],
      explanation: 'Changed all armor to matte black.',
    })
    const result = parseAssistantResponse(json)
    expect(result.actions).toHaveLength(2)
    expect(result.actions[0].action).toBe('change_material')
  })

  it('parses a response wrapped in markdown fences', () => {
    const text = '```json\n{"actions":[],"explanation":"Done."}\n```'
    const result = parseAssistantResponse(text)
    expect(result.actions).toHaveLength(0)
  })

  it('throws on invalid response shape', () => {
    expect(() => parseAssistantResponse('{"wrong":"schema"}')).toThrow()
    expect(() => parseAssistantResponse('not json')).toThrow()
  })

  it('handles clear_avatar action', () => {
    const json = JSON.stringify({
      actions: [{ action: 'clear_avatar' }],
      explanation: 'Cleared the avatar.',
    })
    const result = parseAssistantResponse(json)
    expect(result.actions[0].action).toBe('clear_avatar')
  })
})
