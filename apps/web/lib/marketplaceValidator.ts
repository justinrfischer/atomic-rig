/**
 * Marketplace Validator
 *
 * Runs export-target validators against an assembled scene and returns
 * per-platform stats suitable for storage in marketplace_items.platform_stats.
 *
 * Designed for client-side use in the editor: the caller passes in the
 * assembled ExportComponents + SkeletonData that are already live in the editor
 * state. The results are sent to the listing creation API as `platformStats`.
 *
 * The API route performs independent sanity checks (e.g. rejecting clearly
 * oversized assets) rather than re-running the full Three.js pipeline server-side.
 */

'use client'

import { applyFormatters, estimateTriangleCount } from './exportFormatter'
import type { ExportComponent, FormatterMeta } from './exportFormatter'
import type { SkeletonData } from './skeletonLoader'
import { vrchatPCTarget, vrchatQuestTarget } from './exportTargets/vrchat'
import type { ExportTarget } from './exportTargets/index'
import type {
  CompatiblePlatform,
  PlatformStats,
  PlatformValidationResult,
  VRChatPerformanceRank,
} from './types/marketplace'

// ---------------------------------------------------------------------------
// VRChat performance rank thresholds
// Derived from https://docs.vrchat.com/docs/avatar-performance-ranking-system
// ---------------------------------------------------------------------------

interface VRChatRankThresholds {
  triangles: number
  bones: number
  skinnedMeshes: number
  materials: number
}

const VRCHAT_PC_RANKS: Array<{ rank: VRChatPerformanceRank; thresholds: VRChatRankThresholds }> = [
  { rank: 'Excellent', thresholds: { triangles: 32_000,  bones: 75,  skinnedMeshes: 1, materials: 4 } },
  { rank: 'Good',      thresholds: { triangles: 70_000,  bones: 150, skinnedMeshes: 2, materials: 8 } },
  { rank: 'Medium',    thresholds: { triangles: 70_000,  bones: 256, skinnedMeshes: 8, materials: 16 } },
  { rank: 'Poor',      thresholds: { triangles: 70_000,  bones: 400, skinnedMeshes: 16, materials: 32 } },
  { rank: 'VeryPoor',  thresholds: { triangles: Infinity, bones: Infinity, skinnedMeshes: Infinity, materials: Infinity } },
]

const VRCHAT_QUEST_RANKS: Array<{ rank: VRChatPerformanceRank; thresholds: VRChatRankThresholds }> = [
  { rank: 'Excellent', thresholds: { triangles: 7_500,  bones: 75,  skinnedMeshes: 1, materials: 2 } },
  { rank: 'Good',      thresholds: { triangles: 10_000, bones: 90,  skinnedMeshes: 1, materials: 2 } },
  { rank: 'Medium',    thresholds: { triangles: 15_000, bones: 150, skinnedMeshes: 2, materials: 4 } },
  { rank: 'Poor',      thresholds: { triangles: 20_000, bones: 150, skinnedMeshes: 4, materials: 4 } },
  { rank: 'VeryPoor',  thresholds: { triangles: Infinity, bones: Infinity, skinnedMeshes: Infinity, materials: Infinity } },
]

function computeVRChatRank(
  meta: FormatterMeta,
  rankTable: typeof VRCHAT_PC_RANKS
): VRChatPerformanceRank {
  for (const { rank, thresholds } of rankTable) {
    if (
      meta.estimatedTriangles <= thresholds.triangles &&
      meta.estimatedBones <= thresholds.bones &&
      meta.skinnedMeshCount <= thresholds.skinnedMeshes &&
      meta.materialCount <= thresholds.materials
    ) {
      return rank
    }
  }
  return 'VeryPoor'
}

// ---------------------------------------------------------------------------
// Target map
// ---------------------------------------------------------------------------

const TARGET_MAP: Partial<Record<CompatiblePlatform, ExportTarget>> = {
  'vrchat-pc': vrchatPCTarget,
  'vrchat-quest': vrchatQuestTarget,
}

const RANK_TABLE_MAP: Partial<Record<CompatiblePlatform, typeof VRCHAT_PC_RANKS>> = {
  'vrchat-pc': VRCHAT_PC_RANKS,
  'vrchat-quest': VRCHAT_QUEST_RANKS,
}

// ---------------------------------------------------------------------------
// Maximum poly count allowed for any marketplace listing submission
// ---------------------------------------------------------------------------
export const MAX_LISTING_TRIANGLES = 200_000

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Validate the assembled avatar scene for marketplace listing.
 *
 * @param components  ExportComponents from the editor's live scene.
 * @param skeletonData  SkeletonData for the avatar's armature.
 * @param platforms  Which platforms to validate against. Defaults to all known platforms.
 * @param avatarName  Name used in error messages.
 * @returns  PlatformStats — one entry per platform, plus 'generic' stats.
 */
export function validateForMarketplace(
  components: ExportComponent[],
  skeletonData: SkeletonData,
  platforms: CompatiblePlatform[] = ['vrchat-pc', 'vrchat-quest'],
  avatarName: string = 'Avatar'
): PlatformStats {
  const stats: PlatformStats = {}

  for (const platform of platforms) {
    const target = TARGET_MAP[platform]

    if (!target) {
      // Generic platform: just compute triangle/bone counts without a target validator
      const { meta } = applyFormatters(components, [estimateTriangleCount], {
        target: {
          id: 'generic',
          label: 'Generic',
          limits: { triangles: MAX_LISTING_TRIANGLES, bones: 1000, skinnedMeshes: 64, materials: 64 },
        },
        avatarName,
        skeletonData,
        processing: { meshCombining: 'per-bit', decimation: { enabled: false, targetTriangles: -1 }, atlasing: { enabled: false, resolution: 1024 } },
      })
      const result: PlatformValidationResult = {
        passed: meta.estimatedTriangles <= MAX_LISTING_TRIANGLES,
        triCount: meta.estimatedTriangles,
        boneCount: meta.estimatedBones,
        skinnedMeshCount: meta.skinnedMeshCount,
        materialCount: meta.materialCount,
        errors: meta.estimatedTriangles > MAX_LISTING_TRIANGLES
          ? [`Triangle count (${meta.estimatedTriangles.toLocaleString()}) exceeds the maximum allowed for listings (${MAX_LISTING_TRIANGLES.toLocaleString()}).`]
          : [],
        warnings: [],
      }
      stats[platform] = result
      continue
    }

    // Run only the measurement formatters (not the full mutating pipeline)
    // to avoid cloning + mutating the live scene.
    const { meta } = applyFormatters(components, [estimateTriangleCount], {
      target: {
        id: target.id,
        label: target.label,
        limits: target.limits,
      },
      avatarName,
      skeletonData,
      processing: { meshCombining: 'per-bit', decimation: { enabled: false, targetTriangles: -1 }, atlasing: { enabled: false, resolution: 1024 } },
    })

    // Bone count from skeleton data (estimateTriangleCount touches meta.estimatedBones = 0 by default)
    const boneCount = skeletonData.boneNames.length

    // Run the platform validator for errors/warnings
    const validationResult = target.validator(components, skeletonData, target.limits, meta)

    const rankTable = RANK_TABLE_MAP[platform]
    const rank = rankTable
      ? computeVRChatRank({ ...meta, estimatedBones: boneCount }, rankTable)
      : undefined

    const result: PlatformValidationResult = {
      passed:
        validationResult.valid &&
        meta.estimatedTriangles <= MAX_LISTING_TRIANGLES,
      rank,
      triCount: meta.estimatedTriangles,
      boneCount,
      skinnedMeshCount: meta.skinnedMeshCount,
      materialCount: meta.materialCount,
      errors: [
        ...validationResult.errors.map((e) => e.message),
        ...(meta.estimatedTriangles > MAX_LISTING_TRIANGLES
          ? [`Triangle count (${meta.estimatedTriangles.toLocaleString()}) exceeds the listing maximum of ${MAX_LISTING_TRIANGLES.toLocaleString()}.`]
          : []),
      ],
      warnings: validationResult.warnings.map((w) => w.message),
    }

    stats[platform] = result
  }

  return stats
}

/**
 * Returns `true` if at least one platform in `stats` passed validation.
 * A listing is publishable only if at least one platform is valid.
 */
export function isListingPublishable(stats: PlatformStats): boolean {
  return Object.values(stats).some((s) => s?.passed === true)
}

/**
 * Server-side sanity check: validate that a client-submitted PlatformStats
 * object is not obviously fraudulent (e.g. claiming 0 triangles for a passing
 * listing). This does NOT re-run Three.js — it just checks ranges.
 *
 * Returns an error string if the stats are suspicious, or null if they look ok.
 */
export function sanitisePlatformStats(stats: PlatformStats): string | null {
  for (const [platform, result] of Object.entries(stats)) {
    if (!result) continue

    if (result.triCount < 0 || result.triCount > 10_000_000) {
      return `Implausible triangle count on platform ${platform}: ${result.triCount}`
    }
    if (result.boneCount !== undefined && (result.boneCount < 0 || result.boneCount > 10_000)) {
      return `Implausible bone count on platform ${platform}: ${result.boneCount}`
    }

    // If claimed as passed, tri count must be under the absolute max
    if (result.passed && result.triCount > MAX_LISTING_TRIANGLES) {
      return `Stats mismatch: platform ${platform} is marked passed but triCount ${result.triCount} exceeds max ${MAX_LISTING_TRIANGLES}`
    }
  }
  return null
}
