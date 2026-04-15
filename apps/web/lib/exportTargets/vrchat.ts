/**
 * VRChat Export Targets
 *
 * Defines preset pipelines for VRChat PC and Quest avatar exports.
 */

import type { ExportTarget } from './index'
import {
  estimateTriangleCount,
  normalizeBoneNames,
  enforceFirstChildOrder,
  setMeshReadWriteOff,
  addViewpointMarker,
  flattenStaticMeshes,
  stripNonEssentialBones,
  rigidSkinParentedMeshes,
} from '../exportFormatter'
import { vrchatValidator, vrchatParentedValidator } from '../validators/vrchat'
import { buildVRChatPatches } from '../skeletonPatcher'

// ---------------------------------------------------------------------------
// VRChat PC
// ---------------------------------------------------------------------------

export const vrchatPCTarget: ExportTarget = {
  id: 'vrchat-pc',
  label: 'VRChat (PC)',
  description:
    'Humanoid rig for VRChat on PC. Import into Unity with VRChat SDK 3.7.0+. Target "Good" performance rank (≤ 70k tris, ≤ 400 bones).',
  platform: 'vrchat',
  formatters: [
    estimateTriangleCount,       // must run first — populates meta for validator
    normalizeBoneNames,          // keep Mixamo names (VRChat SDK auto-maps them)
    enforceFirstChildOrder,      // LowerArm/LowerLeg as first children
    rigidSkinParentedMeshes,     // convert parented bits → SkinnedMesh rigid weights
    setMeshReadWriteOff,
    addViewpointMarker,
    flattenStaticMeshes,
  ],
  validator: vrchatValidator,
  exportOptions: {
    binary: true,
    embedImages: true,
    animations: true,
  },
  limits: {
    triangles: 70_000,
    bones: 400,
    skinnedMeshes: 16,
    materials: 32,
  },
  defaultProcessing: {
    meshCombining: 'per-material',
    decimation: { enabled: false, targetTriangles: 70_000 },
    atlasing: { enabled: false, resolution: 2048 },
  },
  patches: buildVRChatPatches(),
  recommendedPose: 'a-pose',
  defaultFormat: 'fbx',
  supportedFormats: ['glb', 'fbx', 'usdz'],
}

// ---------------------------------------------------------------------------
// VRChat Quest — skinned
// ---------------------------------------------------------------------------

export const vrchatQuestTarget: ExportTarget = {
  id: 'vrchat-quest',
  label: 'VRChat (Quest)',
  description:
    'Optimized for Meta Quest. Bit meshes are converted to SkinnedMeshes with rigid weights shared on one skeleton. Target "Good" rank (≤ 10k tris, ≤ 150 bones).',
  platform: 'vrchat',
  formatters: [
    estimateTriangleCount,
    normalizeBoneNames,
    enforceFirstChildOrder,
    stripNonEssentialBones,      // trim to Quest bone budget
    rigidSkinParentedMeshes,     // convert parented bits → SkinnedMesh rigid weights
    setMeshReadWriteOff,
    addViewpointMarker,
    flattenStaticMeshes,
  ],
  validator: vrchatValidator,
  exportOptions: {
    binary: true,
    embedImages: true,
    animations: false,
  },
  limits: {
    triangles: 10_000,
    bones: 150,
    skinnedMeshes: 2,
    materials: 4,
  },
  defaultProcessing: {
    meshCombining: 'full',
    decimation: { enabled: true, targetTriangles: 10_000 },
    atlasing: { enabled: true, resolution: 1024 },
  },
  patches: buildVRChatPatches(),
  recommendedPose: 'a-pose',
  defaultFormat: 'fbx',
}

// ---------------------------------------------------------------------------
// VRChat Quest — parented (test target)
//
// Same pipeline as vrchatQuestTarget but WITHOUT rigidSkinParentedMeshes.
// Bit meshes are exported as regular MeshRenderers parented to bones rather
// than as SkinnedMeshRenderers.  Use this to test whether Unity / VRChat
// handles bone-parented static meshes correctly without full skinning data.
// ---------------------------------------------------------------------------

export const vrchatQuestParentedTarget: ExportTarget = {
  id: 'vrchat-quest-parented',
  label: 'VRChat (Quest) Parented',
  description:
    'Quest export keeping bit meshes as bone-parented static renderers (no rigid skin weights). Use to compare against the skinned Quest target — parented meshes still track bones rigidly but skip GLB skinning data.',
  platform: 'vrchat',
  formatters: [
    estimateTriangleCount,
    normalizeBoneNames,
    enforceFirstChildOrder,
    stripNonEssentialBones,
    setMeshReadWriteOff,
    addViewpointMarker,
    flattenStaticMeshes,
    // NOTE: rigidSkinParentedMeshes intentionally omitted — this is the test variable
  ],
  validator: vrchatParentedValidator,
  exportOptions: {
    binary: true,
    embedImages: true,
    animations: false,
  },
  limits: {
    triangles: 10_000,
    bones: 150,
    skinnedMeshes: 2,
    materials: 4,
  },
  defaultProcessing: {
    meshCombining: 'per-bit',
    decimation: { enabled: false, targetTriangles: 10_000 },
    atlasing: { enabled: false, resolution: 512 },
  },
  patches: buildVRChatPatches(),
  recommendedPose: 'a-pose',
}
