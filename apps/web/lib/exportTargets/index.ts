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
