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
import { MIXAMO_TPOSE_WORLD_POSITIONS } from '@/lib/mixamoTPose'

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
      tposeWorldPositions: MIXAMO_TPOSE_WORLD_POSITIONS,
    },
  })
}
