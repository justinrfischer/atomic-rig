import { describe, it, expect } from 'vitest'
import {
  LABEL_CATEGORIES,
  regionToMixamo,
  labelsToPreferredJointTypes,
  deriveRegionLabels,
} from '@/lib/constants/bitLabels'

describe('LABEL_CATEGORIES', () => {
  it('includes region, style, shape, material_look, type', () => {
    const ids = LABEL_CATEGORIES.map(c => c.id)
    expect(ids).toContain('region')
    expect(ids).toContain('style')
    expect(ids).toContain('shape')
    expect(ids).toContain('material_look')
    expect(ids).toContain('type')
  })

  it('region category includes arms, hands, fingers, torso, head, legs, feet, universal', () => {
    const regionCat = LABEL_CATEGORIES.find(c => c.id === 'region')!
    const values = regionCat.predefined.map(l => l.value)
    expect(values).toContain('arms')
    expect(values).toContain('hands')
    expect(values).toContain('fingers')
    expect(values).toContain('torso')
    expect(values).toContain('head')
    expect(values).toContain('universal')
  })
})

describe('regionToMixamo', () => {
  it('maps arms to all arm Mixamo bones', () => {
    const bones = regionToMixamo('arms')
    expect(bones).toContain('LeftShoulder')
    expect(bones).toContain('LeftArm')
    expect(bones).toContain('LeftForeArm')
    expect(bones).toContain('RightShoulder')
  })

  it('maps hands to LeftHand and RightHand only', () => {
    const bones = regionToMixamo('hands')
    expect(bones).toContain('LeftHand')
    expect(bones).toContain('RightHand')
    expect(bones).not.toContain('LeftHandIndex1')
  })

  it('maps fingers to all finger joints', () => {
    const bones = regionToMixamo('fingers')
    expect(bones).toContain('LeftHandIndex1')
    expect(bones).toContain('LeftHandPinky3')
    expect(bones).toContain('RightHandThumb1')
  })

  it('returns empty array for universal', () => {
    expect(regionToMixamo('universal')).toEqual([])
  })

  it('returns empty array for unknown region', () => {
    expect(regionToMixamo('nonexistent')).toEqual([])
  })
})

describe('labelsToPreferredJointTypes', () => {
  it('combines Mixamo bones for all region labels, deduped', () => {
    const result = labelsToPreferredJointTypes({ region: ['arms', 'hands'] })
    expect(result).toContain('LeftShoulder')
    expect(result).toContain('LeftHand')
    expect(new Set(result).size).toBe(result.length)
  })

  it('returns empty array when no region key', () => {
    expect(labelsToPreferredJointTypes({ style: ['sci-fi'] })).toEqual([])
  })

  it('returns empty array for universal-only region', () => {
    expect(labelsToPreferredJointTypes({ region: ['universal'] })).toEqual([])
  })
})

describe('deriveRegionLabels', () => {
  it('converts anatomy preferred_joint_types to generic region labels', () => {
    const result = deriveRegionLabels(['LeftWrist', 'RightWrist', 'LeftThumb'])
    expect(result).toContain('hands')
    expect(result).toContain('fingers')
    expect(result).not.toContain('arms')
  })

  it('deduplicates repeated regions', () => {
    const result = deriveRegionLabels(['LeftHip', 'RightHip', 'LeftKnee'])
    expect(result.filter(r => r === 'legs').length).toBe(1)
  })

  it('returns empty array for empty input', () => {
    expect(deriveRegionLabels([])).toEqual([])
  })
})
