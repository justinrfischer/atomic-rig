/**
 * USDA Exporter — writes USDSkel-rigged avatar to a .usdz archive
 *
 * Hand-written USDA (ASCII USD) serializer. No runtime dependencies.
 * Output is a store-only ZIP (.usdz) per the USDZ/PKzip spec.
 */

import * as THREE from 'three'
import type { ExportComponent } from './exportFormatter'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface TextureEntry {
  /** Path inside the .usdz archive, e.g. "textures/mat_0_diffuse.png" */
  archivePath: string
  /** Raw PNG bytes — populated async by exportAvatarUSD */
  data: Uint8Array
}

export interface MaterialData {
  diffuseColor:       [number, number, number]
  roughness:          number
  metallic:           number
  emissiveColor:      [number, number, number]
  opacity:            number
  clearcoat:          number
  clearcoatRoughness: number
  ior:                number
  diffuseMap?:    string  // archive path
  roughnessMap?:  string
  metallicMap?:   string
  normalMap?:     string
  aoMap?:         string
  emissiveMap?:   string
}

export interface GeometryData {
  points:            Float32Array
  normals:           Float32Array | null
  uvs:               Float32Array | null
  faceVertexCounts:  number[]
  faceVertexIndices: number[]
  /** Face ranges per materialIndex — empty for single-material meshes */
  groups: { faceStart: number; faceCount: number; materialIndex: number }[]
  skinIndices: Uint16Array  // 4 per vertex, flat
  skinWeights: Float32Array // 4 per vertex, flat, normalized
}

// ─── Stubs (replaced task by task) ───────────────────────────────────────────

export function buildJointPaths(_bones: THREE.Bone[]): string[] {
  throw new Error('not implemented')
}

export function formatMatrix4d(_m: THREE.Matrix4): string {
  throw new Error('not implemented')
}

export function normalizeSkinWeights(
  _indices: Uint16Array | Uint8Array,
  _weights: Float32Array,
): { indices: Uint16Array; weights: Float32Array } {
  throw new Error('not implemented')
}

export function extractGeometry(_mesh: THREE.Mesh | THREE.SkinnedMesh): GeometryData {
  throw new Error('not implemented')
}

export function extractMaterialData(
  _mat: THREE.Material,
  _matIndex: number,
): { data: MaterialData; textures: TextureEntry[] } {
  throw new Error('not implemented')
}

export function serializeUSDA(
  _skelComp: ExportComponent,
  _meshComps: ExportComponent[],
  _jointPaths: string[],
): { usda: string; textures: TextureEntry[] } {
  throw new Error('not implemented')
}

export function packUSDZ(_usda: string, _textures: TextureEntry[]): ArrayBuffer {
  throw new Error('not implemented')
}

export async function exportAvatarUSD(
  _formatted: ExportComponent[],
  _avatarName: string,
): Promise<{ blob: Blob; filename: string }> {
  throw new Error('not implemented')
}
