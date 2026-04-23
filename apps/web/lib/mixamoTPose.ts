/**
 * Mixamo T-pose bone world positions and parent/child relationships.
 *
 * Source of truth: public/models/skeleton/mixamo_skel.glb in T-pose.
 * Used to compute intelligent bit placement when live skeleton data is not
 * available (e.g. during batch placements from the AI assistant where the
 * viewport Three.js refs haven't caught up with the store yet).
 *
 * Units: metres, Y-up, world-space. The Armature root has scale=0.01, so
 * positions here are world-metres (already multiplied out).
 *
 * Mirrored: `/api/avatars/bones/route.ts` returns this data to MCP clients.
 */

export type TPoseBoneName =
  | 'Hips'
  | 'Spine'
  | 'Spine1'
  | 'Spine2'
  | 'Neck'
  | 'Head'
  | 'HeadTop_End'
  | 'LeftShoulder'
  | 'LeftArm'
  | 'LeftForeArm'
  | 'LeftHand'
  | 'RightShoulder'
  | 'RightArm'
  | 'RightForeArm'
  | 'RightHand'
  | 'LeftUpLeg'
  | 'LeftLeg'
  | 'LeftFoot'
  | 'LeftToeBase'
  | 'LeftToe_End'
  | 'RightUpLeg'
  | 'RightLeg'
  | 'RightFoot'
  | 'RightToeBase'
  | 'RightToe_End'

export const MIXAMO_TPOSE_WORLD_POSITIONS: Record<TPoseBoneName, [number, number, number]> = {
  Hips:         [ 0.002, 1.061,  0.011],
  Spine:        [ 0.001, 1.156, -0.003],
  Spine1:       [ 0.001, 1.267, -0.019],
  Spine2:       [ 0.000, 1.393, -0.038],
  Neck:         [ 0.000, 1.536, -0.058],
  Head:         [ 0.000, 1.569, -0.055],
  HeadTop_End:  [ 0.000, 1.770, -0.055],
  LeftShoulder: [ 0.068, 1.511, -0.058],
  LeftArm:      [ 0.209, 1.479, -0.058],
  LeftForeArm:  [ 0.440, 1.479, -0.058],
  LeftHand:     [ 0.681, 1.479, -0.058],
  RightShoulder:[-0.067, 1.511, -0.058],
  RightArm:     [-0.208, 1.479, -0.058],
  RightForeArm: [-0.440, 1.479, -0.058],
  RightHand:    [-0.680, 1.479, -0.058],
  LeftUpLeg:    [ 0.098, 1.009,  0.001],
  LeftLeg:      [ 0.098, 0.575,  0.014],
  LeftFoot:     [ 0.098, 0.132, -0.028],
  LeftToeBase:  [ 0.124, 0.000,  0.120],
  LeftToe_End:  [ 0.124, 0.000,  0.180],
  RightUpLeg:   [-0.098, 1.009,  0.001],
  RightLeg:     [-0.098, 0.575,  0.014],
  RightFoot:    [-0.098, 0.132, -0.028],
  RightToeBase: [-0.124, 0.000,  0.120],
  RightToe_End: [-0.124, 0.000,  0.180],
}

/**
 * Natural child bone for each bone in the Mixamo hierarchy.
 * Used to compute bone length (distance from bone to its primary child).
 * Bones with no entry are leaves (tips of fingers/toes, HeadTop_End).
 *
 * For bones with multiple children (Hips → UpLegs + Spine; Spine2 → Neck + Shoulders),
 * the "natural" child is the one that extends the main chain. This keeps bit
 * auto-scaling consistent with how humans read proportions.
 */
export const MIXAMO_BONE_PRIMARY_CHILD: Partial<Record<TPoseBoneName, TPoseBoneName>> = {
  Hips:          'Spine',
  Spine:         'Spine1',
  Spine1:        'Spine2',
  Spine2:        'Neck',
  Neck:          'Head',
  Head:          'HeadTop_End',
  LeftShoulder:  'LeftArm',
  LeftArm:       'LeftForeArm',
  LeftForeArm:   'LeftHand',
  RightShoulder: 'RightArm',
  RightArm:      'RightForeArm',
  RightForeArm:  'RightHand',
  LeftUpLeg:     'LeftLeg',
  LeftLeg:       'LeftFoot',
  LeftFoot:      'LeftToeBase',
  LeftToeBase:   'LeftToe_End',
  RightUpLeg:    'RightLeg',
  RightLeg:      'RightFoot',
  RightFoot:     'RightToeBase',
  RightToeBase:  'RightToe_End',
  // Leaves (LeftHand, RightHand, HeadTop_End, toe ends) have no primary child.
}

/**
 * Fallback bone length in metres for leaf bones (Hand, HeadTop_End, Toe_End,
 * and any bone the user places a bit on whose primary child is missing from
 * the T-pose map). Chosen to roughly match the scale of an adjacent segment
 * so auto-scaled bits don't end up too tiny or too large.
 */
const LEAF_BONE_FALLBACK_LENGTH = 0.15

/**
 * Get the T-pose primary-child position for a bone, or null if it's a leaf.
 * Use together with MIXAMO_TPOSE_WORLD_POSITIONS to compute bone length.
 */
export function getTPosePrimaryChildPosition(
  boneName: string,
): [number, number, number] | null {
  const childName = MIXAMO_BONE_PRIMARY_CHILD[boneName as TPoseBoneName]
  if (!childName) return null
  return MIXAMO_TPOSE_WORLD_POSITIONS[childName] ?? null
}

/**
 * Synthesise an "average child position" for a bone from T-pose data.
 * For leaf bones, offsets LEAF_BONE_FALLBACK_LENGTH along +Y so the
 * intelligent placement still has a non-zero bone direction / length to
 * work with.
 */
export function getTPoseAverageChildPosition(
  boneName: string,
): [number, number, number] | null {
  const childPos = getTPosePrimaryChildPosition(boneName)
  if (childPos) return childPos

  const bonePos = MIXAMO_TPOSE_WORLD_POSITIONS[boneName as TPoseBoneName]
  if (!bonePos) return null

  // Leaf bone — offset by a small amount so scale math has a non-zero length.
  return [bonePos[0], bonePos[1] + LEAF_BONE_FALLBACK_LENGTH, bonePos[2]]
}
