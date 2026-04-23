/**
 * GET /api/avatars/bones
 *
 * Returns the canonical list of Mixamo humanoid bone names and coordinate-space
 * metadata required to compute correct MCP transform values.
 *
 * KEY NOTE — Armature Scale:
 *   The avatar skeleton's Armature root has scale=0.01 (Mixamo cm→m convention).
 *   All bit transform values are Armature-local, so multiply desired world-metre
 *   values by 100 to get the correct local value.
 *     e.g. 0.5m chest width → scale[0] = 50
 *          0.1m above bone   → position[1] = 10
 *   Rotation is Euler XYZ in RADIANS: 90° = 1.5708
 */

import { NextResponse } from 'next/server'
import { MIXAMO_BONES } from '@/lib/mixamoBones'

export async function GET() {
  return NextResponse.json({
    /**
     * Bone list for bit attachment (jointId values).
     */
    bones: MIXAMO_BONES,

    /**
     * Coordinate-space metadata — read before writing transforms.
     *
     * armatureScale: 0.01
     *   The Armature root scale. All bit transforms are Armature-local.
     *   Multiply desired world-metre values by 100 (= 1/armatureScale).
     *
     * transformConvention:
     *   position/scale units: Armature-local (world metres × 100)
     *   rotation: Euler XYZ in radians
     *
     * tposeWorldPositions:
     *   X,Y,Z world-space positions (in metres) of each key bone in the
     *   default Mixamo T-pose. Use these to compute local offsets:
     *     local_offset = (world_target − bone_world_position) × 100
     */
    coordinateSpace: {
      armatureScale: 0.01,
      transformConvention: {
        position: 'Armature-local (world metres × 100)',
        scale: 'Armature-local (world metres × 100)',
        rotation: 'Euler XYZ, radians',
      },
      tposeWorldPositions: {
        // World-space bone positions (metres) in T-pose, derived from mixamo_skel.glb
        Hips:           [0.002, 1.061,  0.011],
        Spine:          [0.001, 1.156, -0.003],
        Spine1:         [0.001, 1.267, -0.019],
        Spine2:         [0.000, 1.393, -0.038],
        Neck:           [0.000, 1.536, -0.058],
        Head:           [0.000, 1.569, -0.055],
        LeftShoulder:   [0.068, 1.511, -0.058],
        LeftArm:        [0.209, 1.479, -0.058],
        LeftForeArm:    [0.440, 1.479, -0.058],
        LeftHand:       [0.681, 1.479, -0.058],
        RightShoulder: [-0.067, 1.511, -0.058],
        RightArm:      [-0.208, 1.479, -0.058],
        RightForeArm:  [-0.440, 1.479, -0.058],
        RightHand:     [-0.680, 1.479, -0.058],
        LeftUpLeg:      [0.098, 1.009,  0.001],
        LeftLeg:        [0.098, 0.575,  0.014],
        LeftFoot:       [0.098, 0.132, -0.028],
        LeftToeBase:    [0.124, 0.000,  0.120],
        RightUpLeg:    [-0.098, 1.009,  0.001],
        RightLeg:      [-0.098, 0.575,  0.014],
        RightFoot:     [-0.098, 0.132, -0.028],
        RightToeBase:  [-0.124, 0.000,  0.120],
      },
    },
  })
}
