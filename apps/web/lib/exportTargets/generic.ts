/**
 * Generic GLB Export Target
 *
 * Pass-through preset with no platform-specific transforms.
 * Useful for importing into custom pipelines (Blender, Unity, etc.).
 */

import type { ExportTarget } from './index'
import { estimateTriangleCount, rigidSkinParentedMeshes } from '../exportFormatter'
import type { ValidationResult } from '../validators/vrchat'

const genericValidator = (): ValidationResult => ({
  valid: true,
  errors: [],
  warnings: [],
})

export const genericTarget: ExportTarget = {
  id: 'generic',
  label: 'Generic',
  description: 'Raw GLB export with no platform transforms. Import into Blender, Unity, or any GLTF-compatible tool.',
  platform: 'generic',
  formatters: [estimateTriangleCount, rigidSkinParentedMeshes],
  validator: genericValidator,
  exportOptions: {
    binary: true,
    embedImages: true,
    animations: true,
  },
  limits: {
    triangles: Infinity,
    bones: Infinity,
    skinnedMeshes: Infinity,
    materials: Infinity,
  },
  defaultProcessing: {
    meshCombining: 'per-bit',
    decimation: { enabled: false, targetTriangles: -1 },
    atlasing: { enabled: false, resolution: 1024 },
  },
  defaultFormat: 'glb',
  supportedFormats: ['glb', 'fbx', 'usdz'],
}
