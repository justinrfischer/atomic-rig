/**
 * Export Target Registry
 *
 * An export target is a named preset that bundles:
 * - a formatter pipeline
 * - a validator function
 * - GLTFExporter options
 * - triangle / bone / mesh / material limits
 *
 * Adding a new platform is purely additive — import its preset here and add to EXPORT_TARGETS.
 */

import type { ComponentFormatter } from '../exportFormatter'
import type { ValidationResult } from '../validators/vrchat'
import type { SkeletonPatch } from '../skeletonPatcher'
import type { PoseId } from '../skeletonPoser'
import type { ExportProcessingOptions } from '../exportProcessingOptions'

export type { ExportProcessingOptions }

// ---------------------------------------------------------------------------
// Core types
// ---------------------------------------------------------------------------

export interface ExportLimits {
  triangles: number
  bones: number
  skinnedMeshes: number
  materials: number
}

export type ValidatorFn = (
  components: import('../exportFormatter').ExportComponent[],
  skeletonData: import('../skeletonLoader').SkeletonData,
  limits: ExportLimits,
  meta: import('../exportFormatter').FormatterMeta
) => ValidationResult

export interface GLTFExporterOptions {
  binary: boolean
  embedImages: boolean
  animations: boolean
}

export interface ExportTarget {
  id: string
  label: string
  description: string
  platform: string
  formatters: ComponentFormatter[]
  validator: ValidatorFn
  exportOptions: GLTFExporterOptions
  limits: ExportLimits
  /**
   * Default processing options for this target.
   * Merged with user overrides in ExportGLBModal before the pipeline runs.
   */
  defaultProcessing: ExportProcessingOptions
  /**
   * Optional structural patches that can fix skeleton issues for this target.
   * Populated by targets that know their specific hierarchy requirements.
   */
  patches?: SkeletonPatch[]
  /**
   * The bind pose this target works best with.  Shown as a default in the
   * export modal and respected by the GLB export pipeline.
   */
  recommendedPose?: PoseId
  /**
   * The default export file format for this target.
   * VRChat targets default to 'fbx' (Unity-native); all others default to 'glb'.
   */
  defaultFormat?: 'glb' | 'fbx' | 'usdz'
  /**
   * Formats available in the export modal for this target.
   * Modal defaults to ['glb', 'fbx'] when absent — existing targets need no changes.
   */
  supportedFormats?: ('glb' | 'fbx' | 'usdz')[]
}

// ---------------------------------------------------------------------------
// Registry (lazy imports avoid circular deps between target files)
// ---------------------------------------------------------------------------

import { vrchatPCTarget, vrchatQuestTarget, vrchatQuestParentedTarget } from './vrchat'
import { genericTarget } from './generic'

export const EXPORT_TARGETS: ExportTarget[] = [
  vrchatPCTarget,
  vrchatQuestTarget,
  vrchatQuestParentedTarget,
  genericTarget,
]

export function getExportTarget(id: string): ExportTarget | undefined {
  return EXPORT_TARGETS.find((t) => t.id === id)
}
