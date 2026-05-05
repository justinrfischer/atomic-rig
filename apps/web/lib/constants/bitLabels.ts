export interface LabelOption {
  value: string
  label: string
}

export interface LabelCategory {
  id: string
  label: string
  description: string
  predefined: LabelOption[]
  multiSelect: boolean
}

export const LABEL_CATEGORIES: LabelCategory[] = [
  {
    id: 'region',
    label: 'Body Region',
    description: 'Where on the body this bit is designed to go',
    multiSelect: true,
    predefined: [
      { value: 'head',      label: 'Head' },
      { value: 'torso',     label: 'Torso' },
      { value: 'arms',      label: 'Arms' },
      { value: 'hands',     label: 'Hands' },
      { value: 'fingers',   label: 'Fingers' },
      { value: 'legs',      label: 'Legs' },
      { value: 'feet',      label: 'Feet' },
      { value: 'universal', label: 'Universal' },
    ],
  },
  {
    id: 'style',
    label: 'Style',
    description: 'Aesthetic theme',
    multiSelect: true,
    predefined: [
      { value: 'sci-fi',     label: 'Sci-Fi' },
      { value: 'cyberpunk',  label: 'Cyberpunk' },
      { value: 'fantasy',    label: 'Fantasy' },
      { value: 'military',   label: 'Military' },
      { value: 'industrial', label: 'Industrial' },
      { value: 'steampunk',  label: 'Steampunk' },
      { value: 'organic',    label: 'Organic / Bio' },
      { value: 'minimalist', label: 'Minimalist' },
      { value: 'horror',     label: 'Horror' },
      { value: 'sports',     label: 'Sports' },
    ],
  },
  {
    id: 'shape',
    label: 'Shape',
    description: 'Dominant geometric form',
    multiSelect: true,
    predefined: [
      { value: 'cylindrical', label: 'Cylindrical' },
      { value: 'flat-panel',  label: 'Flat Panel' },
      { value: 'angular',     label: 'Angular' },
      { value: 'rounded',     label: 'Rounded' },
      { value: 'elongated',   label: 'Elongated' },
      { value: 'compact',     label: 'Compact' },
      { value: 'spiky',       label: 'Spiky / Edged' },
      { value: 'asymmetric',  label: 'Asymmetric' },
    ],
  },
  {
    id: 'material_look',
    label: 'Material Look',
    description: 'Visual surface character',
    multiSelect: true,
    predefined: [
      { value: 'metallic',    label: 'Metallic' },
      { value: 'armored',     label: 'Armored' },
      { value: 'glowing',     label: 'Glowing / Neon' },
      { value: 'weathered',   label: 'Weathered' },
      { value: 'stone',       label: 'Stone' },
      { value: 'fabric',      label: 'Fabric / Soft' },
      { value: 'transparent', label: 'Transparent' },
      { value: 'clean',       label: 'Clean / Polished' },
    ],
  },
  {
    id: 'type',
    label: 'Type',
    description: 'Functional role',
    multiSelect: true,
    predefined: [
      { value: 'armor',       label: 'Armor / Plating' },
      { value: 'structure',   label: 'Structure / Frame' },
      { value: 'joint-cover', label: 'Joint Cover' },
      { value: 'decoration',  label: 'Decoration' },
      { value: 'weapon',      label: 'Weapon' },
      { value: 'wing-fin',    label: 'Wing / Fin' },
      { value: 'tube-cable',  label: 'Tube / Cable' },
    ],
  },
]

const REGION_TO_MIXAMO_MAP: Record<string, string[]> = {
  head: ['Head', 'Neck'],
  torso: ['Spine', 'Spine1', 'Spine2', 'Hips'],
  arms: [
    'LeftShoulder', 'LeftArm', 'LeftForeArm',
    'RightShoulder', 'RightArm', 'RightForeArm',
  ],
  hands: ['LeftHand', 'RightHand'],
  fingers: [
    'LeftHandThumb1', 'LeftHandThumb2', 'LeftHandThumb3',
    'LeftHandIndex1', 'LeftHandIndex2', 'LeftHandIndex3',
    'LeftHandMiddle1', 'LeftHandMiddle2', 'LeftHandMiddle3',
    'LeftHandRing1', 'LeftHandRing2', 'LeftHandRing3',
    'LeftHandPinky1', 'LeftHandPinky2', 'LeftHandPinky3',
    'RightHandThumb1', 'RightHandThumb2', 'RightHandThumb3',
    'RightHandIndex1', 'RightHandIndex2', 'RightHandIndex3',
    'RightHandMiddle1', 'RightHandMiddle2', 'RightHandMiddle3',
    'RightHandRing1', 'RightHandRing2', 'RightHandRing3',
    'RightHandPinky1', 'RightHandPinky2', 'RightHandPinky3',
  ],
  legs: ['LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg'],
  feet: ['LeftFoot', 'LeftToeBase', 'RightFoot', 'RightToeBase'],
  universal: [],
}

const ANATOMY_TO_REGION: Record<string, string> = {
  HeadTop: 'head', HeadFront: 'head', HeadBack: 'head', HeadLeft: 'head', HeadRight: 'head',
  TorsoTop: 'torso', TorsoFront: 'torso', TorsoBack: 'torso',
  TorsoLeft: 'torso', TorsoRight: 'torso', TorsoBottom: 'torso',
  LeftShoulder: 'arms', RightShoulder: 'arms',
  LeftElbow: 'arms', RightElbow: 'arms',
  LeftWrist: 'hands', RightWrist: 'hands',
  LeftThumb: 'fingers', RightThumb: 'fingers',
  LeftIndex: 'fingers', RightIndex: 'fingers',
  LeftMiddle: 'fingers', RightMiddle: 'fingers',
  LeftRing: 'fingers', RightRing: 'fingers',
  LeftPinky: 'fingers', RightPinky: 'fingers',
  LeftHip: 'legs', RightHip: 'legs',
  LeftKnee: 'legs', RightKnee: 'legs',
  LeftAnkle: 'feet', RightAnkle: 'feet',
}

export function regionToMixamo(region: string): string[] {
  return REGION_TO_MIXAMO_MAP[region] ?? []
}

export function labelsToPreferredJointTypes(labels: Record<string, string[]>): string[] {
  const regions = labels['region'] ?? []
  const seen = new Set<string>()
  const result: string[] = []
  for (const region of regions) {
    for (const bone of regionToMixamo(region)) {
      if (!seen.has(bone)) {
        seen.add(bone)
        result.push(bone)
      }
    }
  }
  return result
}

export function deriveRegionLabels(anatomyNames: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const name of anatomyNames) {
    const region = ANATOMY_TO_REGION[name]
    if (region && !seen.has(region)) {
      seen.add(region)
      result.push(region)
    }
  }
  return result
}
