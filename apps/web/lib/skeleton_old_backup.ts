/**
 * Skeleton System - Bipedal humanoid skeleton definition
 * 
 * Defines the joint hierarchy and positions for a bipedal avatar.
 * Bits will attach to these joints to build the complete avatar.
 */

import { Vector3 } from 'three'

export type JointType = 
  | 'head' | 'neck' | 'spine'
  | 'shoulder' | 'elbow' | 'wrist' | 'hand'
  | 'hip' | 'knee' | 'ankle' | 'foot'

export interface Joint {
  id: string
  name: string
  type: JointType
  position: Vector3
  parent?: string  // Parent joint ID for hierarchy
  children: string[]
  // Attachment points for bits
  attachmentSlots: string[]
}

export interface SkeletonDefinition {
  name: string
  version: string
  joints: Record<string, Joint>
  rootJoint: string
}

/**
 * Bipedal Skeleton v1
 * 
 * 27 joints total:
 * - 1 head
 * - 1 neck
 * - 3 spine (upper, mid, lower)
 * - 2 shoulders
 * - 2 elbows
 * - 2 wrists
 * - 2 hands
 * - 2 hips
 * - 2 knees
 * - 2 ankles
 * - 2 feet
 * - 6 fingers (3 per hand - simplified)
 */
export const BipedalSkeletonV1: SkeletonDefinition = {
  name: 'Bipedal Humanoid',
  version: '1.0',
  rootJoint: 'spine_lower',
  
  joints: {
    // ===== SPINE & HEAD =====
    'spine_lower': {
      id: 'spine_lower',
      name: 'Lower Spine',
      type: 'spine',
      position: new Vector3(0, 0.85, 0), // Center/root
      children: ['spine_mid', 'hip_left', 'hip_right'],
      attachmentSlots: ['core', 'pelvis']
    },
    
    'spine_mid': {
      id: 'spine_mid',
      name: 'Mid Spine',
      type: 'spine',
      position: new Vector3(0, 1.15, 0),
      parent: 'spine_lower',
      children: ['spine_upper'],
      attachmentSlots: ['torso_mid']
    },
    
    'spine_upper': {
      id: 'spine_upper',
      name: 'Upper Spine',
      type: 'spine',
      position: new Vector3(0, 1.35, 0),
      parent: 'spine_mid',
      children: ['neck', 'shoulder_left', 'shoulder_right'],
      attachmentSlots: ['chest', 'back']
    },
    
    'neck': {
      id: 'neck',
      name: 'Neck',
      type: 'neck',
      position: new Vector3(0, 1.5, 0),
      parent: 'spine_upper',
      children: ['head'],
      attachmentSlots: ['neck']
    },
    
    'head': {
      id: 'head',
      name: 'Head',
      type: 'head',
      position: new Vector3(0, 1.7, 0),
      parent: 'neck',
      children: [],
      attachmentSlots: ['head', 'face', 'helmet']
    },
    
    // ===== LEFT ARM =====
    'shoulder_left': {
      id: 'shoulder_left',
      name: 'Left Shoulder',
      type: 'shoulder',
      position: new Vector3(-0.2, 1.35, 0),
      parent: 'spine_upper',
      children: ['elbow_left'],
      attachmentSlots: ['shoulder']
    },
    
    'elbow_left': {
      id: 'elbow_left',
      name: 'Left Elbow',
      type: 'elbow',
      position: new Vector3(-0.45, 1.1, 0),
      parent: 'shoulder_left',
      children: ['wrist_left'],
      attachmentSlots: ['upper_arm', 'elbow']
    },
    
    'wrist_left': {
      id: 'wrist_left',
      name: 'Left Wrist',
      type: 'wrist',
      position: new Vector3(-0.7, 0.85, 0),
      parent: 'elbow_left',
      children: ['hand_left'],
      attachmentSlots: ['forearm', 'wrist']
    },
    
    'hand_left': {
      id: 'hand_left',
      name: 'Left Hand',
      type: 'hand',
      position: new Vector3(-0.8, 0.85, 0),
      parent: 'wrist_left',
      children: ['finger_left_1', 'finger_left_2', 'finger_left_3'],
      attachmentSlots: ['hand', 'palm']
    },
    
    'finger_left_1': {
      id: 'finger_left_1',
      name: 'Left Finger 1',
      type: 'hand',
      position: new Vector3(-0.85, 0.87, 0.02),
      parent: 'hand_left',
      children: [],
      attachmentSlots: ['finger']
    },
    
    'finger_left_2': {
      id: 'finger_left_2',
      name: 'Left Finger 2',
      type: 'hand',
      position: new Vector3(-0.85, 0.85, 0),
      parent: 'hand_left',
      children: [],
      attachmentSlots: ['finger']
    },
    
    'finger_left_3': {
      id: 'finger_left_3',
      name: 'Left Finger 3',
      type: 'hand',
      position: new Vector3(-0.85, 0.83, -0.02),
      parent: 'hand_left',
      children: [],
      attachmentSlots: ['finger']
    },
    
    // ===== RIGHT ARM =====
    'shoulder_right': {
      id: 'shoulder_right',
      name: 'Right Shoulder',
      type: 'shoulder',
      position: new Vector3(0.2, 1.35, 0),
      parent: 'spine_upper',
      children: ['elbow_right'],
      attachmentSlots: ['shoulder']
    },
    
    'elbow_right': {
      id: 'elbow_right',
      name: 'Right Elbow',
      type: 'elbow',
      position: new Vector3(0.45, 1.1, 0),
      parent: 'shoulder_right',
      children: ['wrist_right'],
      attachmentSlots: ['upper_arm', 'elbow']
    },
    
    'wrist_right': {
      id: 'wrist_right',
      name: 'Right Wrist',
      type: 'wrist',
      position: new Vector3(0.7, 0.85, 0),
      parent: 'elbow_right',
      children: ['hand_right'],
      attachmentSlots: ['forearm', 'wrist']
    },
    
    'hand_right': {
      id: 'hand_right',
      name: 'Right Hand',
      type: 'hand',
      position: new Vector3(0.8, 0.85, 0),
      parent: 'wrist_right',
      children: ['finger_right_1', 'finger_right_2', 'finger_right_3'],
      attachmentSlots: ['hand', 'palm']
    },
    
    'finger_right_1': {
      id: 'finger_right_1',
      name: 'Right Finger 1',
      type: 'hand',
      position: new Vector3(0.85, 0.87, 0.02),
      parent: 'hand_right',
      children: [],
      attachmentSlots: ['finger']
    },
    
    'finger_right_2': {
      id: 'finger_right_2',
      name: 'Right Finger 2',
      type: 'hand',
      position: new Vector3(0.85, 0.85, 0),
      parent: 'hand_right',
      children: [],
      attachmentSlots: ['finger']
    },
    
    'finger_right_3': {
      id: 'finger_right_3',
      name: 'Right Finger 3',
      type: 'hand',
      position: new Vector3(0.85, 0.83, -0.02),
      parent: 'hand_right',
      children: [],
      attachmentSlots: ['finger']
    },
    
    // ===== LEFT LEG =====
    'hip_left': {
      id: 'hip_left',
      name: 'Left Hip',
      type: 'hip',
      position: new Vector3(-0.1, 0.8, 0),
      parent: 'spine_lower',
      children: ['knee_left'],
      attachmentSlots: ['hip']
    },
    
    'knee_left': {
      id: 'knee_left',
      name: 'Left Knee',
      type: 'knee',
      position: new Vector3(-0.1, 0.45, 0),
      parent: 'hip_left',
      children: ['ankle_left'],
      attachmentSlots: ['thigh', 'knee']
    },
    
    'ankle_left': {
      id: 'ankle_left',
      name: 'Left Ankle',
      type: 'ankle',
      position: new Vector3(-0.1, 0.1, 0),
      parent: 'knee_left',
      children: ['foot_left'],
      attachmentSlots: ['shin', 'ankle']
    },
    
    'foot_left': {
      id: 'foot_left',
      name: 'Left Foot',
      type: 'foot',
      position: new Vector3(-0.1, 0, 0.05),
      parent: 'ankle_left',
      children: [],
      attachmentSlots: ['foot']
    },
    
    // ===== RIGHT LEG =====
    'hip_right': {
      id: 'hip_right',
      name: 'Right Hip',
      type: 'hip',
      position: new Vector3(0.1, 0.8, 0),
      parent: 'spine_lower',
      children: ['knee_right'],
      attachmentSlots: ['hip']
    },
    
    'knee_right': {
      id: 'knee_right',
      name: 'Right Knee',
      type: 'knee',
      position: new Vector3(0.1, 0.45, 0),
      parent: 'hip_right',
      children: ['ankle_right'],
      attachmentSlots: ['thigh', 'knee']
    },
    
    'ankle_right': {
      id: 'ankle_right',
      name: 'Right Ankle',
      type: 'ankle',
      position: new Vector3(0.1, 0.1, 0),
      parent: 'knee_right',
      children: ['foot_right'],
      attachmentSlots: ['shin', 'ankle']
    },
    
    'foot_right': {
      id: 'foot_right',
      name: 'Right Foot',
      type: 'foot',
      position: new Vector3(0.1, 0, 0.05),
      parent: 'ankle_right',
      children: [],
      attachmentSlots: ['foot']
    }
  }
}

// ===== UTILITY FUNCTIONS =====

/**
 * Get all joints in the skeleton
 */
export function getAllJoints(skeleton: SkeletonDefinition): Joint[] {
  return Object.values(skeleton.joints)
}

/**
 * Get a specific joint by ID
 */
export function getJoint(skeleton: SkeletonDefinition, jointId: string): Joint | undefined {
  return skeleton.joints[jointId]
}

/**
 * Get all child joints of a given joint
 */
export function getChildJoints(skeleton: SkeletonDefinition, jointId: string): Joint[] {
  const joint = skeleton.joints[jointId]
  if (!joint) return []
  return joint.children.map(childId => skeleton.joints[childId]).filter(Boolean)
}

/**
 * Get the parent joint of a given joint
 */
export function getParentJoint(skeleton: SkeletonDefinition, jointId: string): Joint | undefined {
  const joint = skeleton.joints[jointId]
  if (!joint || !joint.parent) return undefined
  return skeleton.joints[joint.parent]
}

/**
 * Calculate the bone vector between a joint and its parent
 */
export function getBoneVector(skeleton: SkeletonDefinition, jointId: string): Vector3 | null {
  const joint = getJoint(skeleton, jointId)
  const parent = joint?.parent ? getParentJoint(skeleton, jointId) : null
  
  if (!joint || !parent) return null
  
  return new Vector3().subVectors(joint.position, parent.position)
}

/**
 * Get all joints of a specific type
 */
export function getJointsByType(skeleton: SkeletonDefinition, type: JointType): Joint[] {
  return getAllJoints(skeleton).filter(joint => joint.type === type)
}

/**
 * Calculate the height of the skeleton (distance from lowest to highest joint)
 */
export function getSkeletonHeight(skeleton: SkeletonDefinition): number {
  const joints = getAllJoints(skeleton)
  const yPositions = joints.map(j => j.position.y)
  return Math.max(...yPositions) - Math.min(...yPositions)
}
