/**
 * Mesh Combiner Formatter
 *
 * Batch formatter that merges bit meshes according to context.processing.meshCombining:
 * - 'full'         → one merged static Mesh for all non-skeleton bits
 * - 'per-material' → one static Mesh per unique material UUID
 * - 'per-bit'      → no-op pass-through
 *
 * Runs BEFORE rigidSkinParentedMeshes on static (un-skinned) meshes.
 * Embeds skinIndex + skinWeight attributes so the deferred skinning step at
 * the end of the pipeline gets correct bone assignments.
 *
 * Vertex positions are transformed to world space via matrixWorld at this
 * stage — the SkinnedMesh bind matrix is set to identity later so the
 * skeleton handles only the animation delta (boneMatrix * boneInverse * worldVertex).
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { ComponentFormatter, ExportComponent, FormatterContext } from '../exportFormatter'

export const meshCombiner: ComponentFormatter = {
  name: 'meshCombiner',
  description: 'Merges bit meshes according to processing.meshCombining mode.',

  apply(component) {
    return component
  },

  applyAll(components, context): ExportComponent[] {
    const mode = context.processing.meshCombining
    if (mode === 'per-bit') return components // no-op — rigidSkinParentedMeshes handles each bit

    const skeleton = components.find((c) => c.id === 'skeleton')
    const bits = components.filter((c) => c.id !== 'skeleton')

    if (mode === 'full') return mergeFull(skeleton, bits, context)
    return mergePerMaterial(skeleton, bits, context)
  },
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build skinIndex (4-component) and skinWeight (4-component) buffer attributes
 * for a geometry where all vertices belong rigidly to one bone.
 */
function buildRigidSkinAttributes(
  vertexCount: number,
  boneIndex: number
): { skinIndex: THREE.BufferAttribute; skinWeight: THREE.BufferAttribute } {
  const indices = new Uint16Array(vertexCount * 4)
  const weights = new Float32Array(vertexCount * 4)
  for (let i = 0; i < vertexCount; i++) {
    indices[i * 4] = boneIndex // slot 0: this bone
    weights[i * 4] = 1.0       // slot 0: full weight
    // slots 1-3 remain 0
  }
  return {
    skinIndex: new THREE.BufferAttribute(indices, 4),
    skinWeight: new THREE.BufferAttribute(weights, 4),
  }
}

/**
 * Resolve the bone index for a component using the boneNames array order,
 * which matches how the skeleton carrier was synthesised in glbExport.ts.
 */
function boneIndexForComponent(comp: ExportComponent, context: FormatterContext): number {
  if (!comp.boneName) return 0
  const idx = context.skeletonData.boneNames.indexOf(comp.boneName)
  return idx >= 0 ? idx : 0
}

// ---------------------------------------------------------------------------
// Attribute normalization
// ---------------------------------------------------------------------------

/**
 * Ensure all geometries have the same optional attribute set before
 * mergeGeometries(). THREE.BufferGeometryUtils.mergeGeometries() throws when
 * some geometries have an attribute (e.g. 'uv') and others do not.
 *
 * Any geometry that is missing an attribute present in at least one other
 * geometry gets a zero-filled attribute with the same itemSize as the reference.
 *
 * Core skin attributes (skinIndex / skinWeight) are excluded — they are added
 * explicitly and consistently by buildRigidSkinAttributes() above.
 */
function normalizeGeometryAttributes(geometries: THREE.BufferGeometry[]): void {
  const managed = new Set(['skinIndex', 'skinWeight'])

  // Collect every attribute name found across all geometries
  const attrNames = new Set<string>()
  for (const g of geometries) {
    for (const name of Object.keys(g.attributes)) {
      if (!managed.has(name)) attrNames.add(name)
    }
  }

  // For each attribute, fill in zero-valued versions where absent
  for (const attrName of attrNames) {
    // Find a reference geometry that has this attribute
    const refGeom = geometries.find((g) => g.attributes[attrName])
    if (!refGeom) continue
    const refAttr = refGeom.attributes[attrName]

    for (const geom of geometries) {
      if (geom.attributes[attrName]) continue
      const count = geom.attributes.position.count
      const data = new Float32Array(count * refAttr.itemSize)
      geom.setAttribute(attrName, new THREE.BufferAttribute(data, refAttr.itemSize))
    }
  }
}

function mergeFull(
  skeleton: ExportComponent | undefined,
  bits: ExportComponent[],
  context: FormatterContext
): ExportComponent[] {
  if (bits.length === 0) return skeleton ? [skeleton] : []

  const geometries = bits.map((b) => {
    const geom = b.mesh.geometry.clone()
    b.mesh.updateMatrixWorld(true)
    geom.applyMatrix4(b.mesh.matrixWorld) // bake into world space

    const boneIdx = boneIndexForComponent(b, context)
    const { skinIndex, skinWeight } = buildRigidSkinAttributes(
      geom.attributes.position.count,
      boneIdx
    )
    geom.setAttribute('skinIndex', skinIndex)
    geom.setAttribute('skinWeight', skinWeight)
    return geom
  })

  normalizeGeometryAttributes(geometries)

  const merged = mergeGeometries(geometries, true) // useGroups=true → geometry.groups[i].materialIndex === i
  if (!merged) {
    context.meta.warnings.push(
      'meshCombiner: mergeGeometries returned null — falling back to per-bit'
    )
    return skeleton ? [skeleton, ...bits] : bits
  }

  // One material per input geometry so textureAtlas can remap UV per group.
  // geometry.groups[i].materialIndex === i, so this array is the source-of-truth
  // for which material tiles get chosen per vertex group.
  const perBitMats = bits.map((b) => {
    const m = Array.isArray(b.mesh.material) ? b.mesh.material[0] : b.mesh.material
    return (m as THREE.Material | null | undefined) ?? new THREE.MeshBasicMaterial()
  })

  const mergedMesh = new THREE.Mesh(merged, perBitMats)
  mergedMesh.name = 'MergedBits'
  mergedMesh.userData.hasSkinAttributes = true

  return skeleton
    ? [skeleton, { id: 'merged-bits', boneName: null, mesh: mergedMesh, originalName: 'MergedBits' }]
    : [{ id: 'merged-bits', boneName: null, mesh: mergedMesh, originalName: 'MergedBits' }]
}

function mergePerMaterial(
  skeleton: ExportComponent | undefined,
  bits: ExportComponent[],
  context: FormatterContext
): ExportComponent[] {
  const groups = new Map<string, ExportComponent[]>()
  for (const bit of bits) {
    const mat = Array.isArray(bit.mesh.material) ? bit.mesh.material[0] : bit.mesh.material
    const key = (mat as THREE.Material | undefined)?.uuid ?? 'unknown'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(bit)
  }

  const result: ExportComponent[] = skeleton ? [skeleton] : []

  for (const [, group] of groups) {
    if (group.length === 1) {
      // Single bit in its material group — rigidSkinParentedMeshes handles it normally
      result.push(group[0])
      continue
    }

    const geometries = group.map((b) => {
      const g = b.mesh.geometry.clone()
      b.mesh.updateMatrixWorld(true)
      g.applyMatrix4(b.mesh.matrixWorld)
      const boneIdx = boneIndexForComponent(b, context)
      const { skinIndex, skinWeight } = buildRigidSkinAttributes(
        g.attributes.position.count,
        boneIdx
      )
      g.setAttribute('skinIndex', skinIndex)
      g.setAttribute('skinWeight', skinWeight)
      return g
    })

    normalizeGeometryAttributes(geometries)

    const merged = mergeGeometries(geometries, false)
    if (!merged) {
      result.push(...group)
      continue
    }

    const firstMat = Array.isArray(group[0].mesh.material)
      ? group[0].mesh.material[0]
      : group[0].mesh.material
    const mergedMesh = new THREE.Mesh(merged, firstMat)
    mergedMesh.name = `MergedMat_${group[0].id}`
    mergedMesh.userData.hasSkinAttributes = true

    result.push({
      id: `merged-mat-${group[0].id}`,
      boneName: null,
      mesh: mergedMesh,
      originalName: mergedMesh.name,
    })
  }

  return result
}
