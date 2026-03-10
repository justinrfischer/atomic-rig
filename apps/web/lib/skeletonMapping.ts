/**
 * Skeleton Attachment Mapping
 * 
 * Maps generic attachment types (used in bit catalog) to specific bone names
 * in different skeleton implementations (Mixamo, custom, etc.)
 */

/**
 * Generic attachment types for categorizing bits
 */
export type AttachmentType =
  | 'head'
  | 'neck'
  | 'torso'
  | 'shoulder'
  | 'arm'
  | 'hand'
  | 'leg'
  | 'foot'
  | 'any'

/**
 * Attachment mapping for Mixamo skeleton
 * 
 * Easy reference table:
 * -----------------
 * Generic Type → Mixamo Bone Names
 */
export const MixamoAttachmentMapping: Record<AttachmentType, string[]> = {
  // Head and neck
  'head': ['Head'],
  'neck': ['Neck'],
  
  // Torso/spine
  'torso': ['Spine', 'Spine1', 'Spine2', 'Hips'],
  
  // Arms and shoulders
  'shoulder': ['LeftShoulder', 'RightShoulder'],
  'arm': [
    'LeftArm', 'LeftForeArm', 
    'RightArm', 'RightForeArm'
  ],
  'hand': [
    'LeftHand', 
    'RightHand',
    // Fingers
    'LeftHandThumb1', 'LeftHandThumb2', 'LeftHandThumb3', 'LeftHandThumb4',
    'LeftHandIndex1', 'LeftHandIndex2', 'LeftHandIndex3', 'LeftHandIndex4',
    'LeftHandMiddle1', 'LeftHandMiddle2', 'LeftHandMiddle3', 'LeftHandMiddle4',
    'LeftHandRing1', 'LeftHandRing2', 'LeftHandRing3', 'LeftHandRing4',
    'LeftHandPinky1', 'LeftHandPinky2', 'LeftHandPinky3', 'LeftHandPinky4',
    'RightHandThumb1', 'RightHandThumb2', 'RightHandThumb3', 'RightHandThumb4',
    'RightHandIndex1', 'RightHandIndex2', 'RightHandIndex3', 'RightHandIndex4',
    'RightHandMiddle1', 'RightHandMiddle2', 'RightHandMiddle3', 'RightHandMiddle4',
    'RightHandRing1', 'RightHandRing2', 'RightHandRing3', 'RightHandRing4',
    'RightHandPinky1', 'RightHandPinky2', 'RightHandPinky3', 'RightHandPinky4'
  ],
  
  // Legs and feet
  'leg': [
    'LeftUpLeg', 'LeftLeg', 
    'RightUpLeg', 'RightLeg'
  ],
  'foot': [
    'LeftFoot', 'LeftToeBase',
    'RightFoot', 'RightToeBase'
  ],
  
  // Any bone (all bones are valid)
  'any': [] // Empty array means "match any bone"
}

/**
 * Get compatible bone names for an attachment type
 */
export function getCompatibleBones(attachmentType: AttachmentType): string[] | null {
  const bones = MixamoAttachmentMapping[attachmentType]
  // If 'any' type or undefined, return null to indicate all bones are compatible
  if (attachmentType === 'any' || bones.length === 0) {
    return null
  }
  return bones
}

/**
 * Check if a bone is compatible with an attachment type
 */
export function isBoneCompatible(boneName: string, attachmentType: AttachmentType): boolean {
  const compatibleBones = getCompatibleBones(attachmentType)
  
  // If null, all bones are compatible
  if (compatibleBones === null) {
    return true
  }
  
  return compatibleBones.includes(boneName)
}

/**
 * All valid attachment types as a const array (canonical source of truth)
 */
export const ATTACHMENT_TYPES: AttachmentType[] = [
  'head', 'neck', 'torso', 'shoulder', 'arm', 'hand',
  'leg', 'foot', 'any',
]

/**
 * Get attachment type category for filtering/display
 */
export function getAttachmentCategory(attachmentType: AttachmentType): string {
  const categories: Record<AttachmentType, string> = {
    'head': 'Head & Face',
    'neck': 'Neck',
    'torso': 'Torso & Spine',
    'shoulder': 'Shoulders',
    'arm': 'Arms',
    'hand': 'Hands & Fingers',
    'leg': 'Legs',
    'foot': 'Feet',
    'any': 'Universal'
  }
  return categories[attachmentType]
}
