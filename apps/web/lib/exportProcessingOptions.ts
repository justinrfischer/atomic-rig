/**
 * Export Processing Options
 *
 * Defines the canonical options for advanced mesh processing applied during
 * GLB export: combining, decimation, and texture atlasing.
 * Each export target supplies `defaultProcessing`; the user can override via
 * the Advanced accordion in ExportGLBModal.
 */

export type MeshCombiningMode = 'full' | 'per-material' | 'per-bit'

export interface ExportProcessingOptions {
  /**
   * How to merge bit meshes before export.
   * - 'full'         → one SkinnedMesh for the entire avatar (requires atlasing when materials differ)
   * - 'per-material' → one mesh per unique material group
   * - 'per-bit'      → no combining; each bit remains its own mesh
   */
  meshCombining: MeshCombiningMode

  decimation: {
    enabled: boolean
    /**
     * Target triangle count. Pass -1 to use the export target's limits.triangles value.
     */
    targetTriangles: number
  }

  atlasing: {
    enabled: boolean
    /** Atlas texture resolution (square). */
    resolution: 512 | 1024 | 2048 | 4096
  }
}

/** Merge user overrides on top of preset defaults. User values win. */
export function mergeProcessingOptions(
  defaults: ExportProcessingOptions,
  overrides?: Partial<ExportProcessingOptions>
): ExportProcessingOptions {
  if (!overrides) return defaults
  return {
    meshCombining: overrides.meshCombining ?? defaults.meshCombining,
    decimation: { ...defaults.decimation, ...overrides.decimation },
    atlasing: { ...defaults.atlasing, ...overrides.atlasing },
  }
}
