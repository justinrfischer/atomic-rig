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

// ─── CRC-32 ──────────────────────────────────────────────────────────────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let j = 0; j < 8; j++) c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    t[i] = c
  }
  return t
})()

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

// ─── Stubs (replaced task by task) ───────────────────────────────────────────

export function buildJointPaths(bones: THREE.Bone[]): string[] {
  return bones.map(bone => {
    const parts: string[] = []
    let cur: THREE.Object3D | null = bone
    // Use isBone property in addition to instanceof so bones loaded from GLTF
    // scenes (which may not pass instanceof checks across module boundaries)
    // are handled correctly.
    while (cur && ((cur as THREE.Bone).isBone === true || cur instanceof THREE.Bone)) {
      parts.unshift(cur.name)
      cur = cur.parent
    }
    return parts.join('/')
  })
}

/**
 * Build USD joint paths from skeleton data (parent-relationship map).
 *
 * The Mixamo skeleton GLB's SkinnedMesh stores anonymous (empty-named) bones;
 * the actual named bone nodes live as separate scene-graph objects populating
 * skeletonData.  Using skeletonData avoids the empty-string joint paths that
 * result from relying on skeleton.bones.name.
 *
 * Paths are in the same order as boneNames so joint indices in
 * primvars:skel:jointIndices remain valid.
 */
export function buildJointPathsFromData(
  boneNames: string[],
  bones: Record<string, { parent: string | null }>,
): string[] {
  const pathCache = new Map<string, string>()

  function getPath(name: string): string {
    if (pathCache.has(name)) return pathCache.get(name)!
    const bone = bones[name]
    const parentName = bone?.parent ?? null
    // Stop at the root (no parent, or parent not in bones = armature node)
    if (!parentName || !bones[parentName]) {
      pathCache.set(name, name)
      return name
    }
    const parentPath = getPath(parentName)
    const path = `${parentPath}/${name}`
    pathCache.set(name, path)
    return path
  }

  return boneNames.map(name => getPath(name))
}

/**
 * Format a THREE.Matrix4 as a USD matrix4d literal (row-major).
 *
 * THREE.Matrix4.elements is column-major:
 *   [m00,m10,m20,m30, m01,m11,m21,m31, m02,m12,m22,m32, m03,m13,m23,m33]
 * USD stores matrices row-major; translation lands in the last row.
 * Reading elements in groups of 4 (transposing) gives the correct USD layout:
 *   USD row 0 = (e[0], e[1], e[2], e[3])
 *   USD row 1 = (e[4], e[5], e[6], e[7])
 *   USD row 2 = (e[8], e[9], e[10], e[11])
 *   USD row 3 = (e[12], e[13], e[14], e[15])  ← translation + 1
 */
export function formatMatrix4d(m: THREE.Matrix4): string {
  const e = m.elements
  const f = (v: number) => parseFloat(v.toFixed(7)).toString()
  const row = (a: number, b: number, c: number, d: number) =>
    `(${f(a)}, ${f(b)}, ${f(c)}, ${f(d)})`
  return (
    `( ${row(e[0],  e[1],  e[2],  e[3])}, ` +
        `${row(e[4],  e[5],  e[6],  e[7])}, ` +
        `${row(e[8],  e[9],  e[10], e[11])}, ` +
        `${row(e[12], e[13], e[14], e[15])} )`
  )
}

// ─── Interleaved-buffer-safe attribute extractors ─────────────────────────────

/** Extract vec3 data via getX/Y/Z — correct for both regular and interleaved BufferAttribute */
function extractAttrVec3(attr: THREE.BufferAttribute): Float32Array {
  const out = new Float32Array(attr.count * 3)
  for (let i = 0; i < attr.count; i++) {
    out[i * 3]     = attr.getX(i)
    out[i * 3 + 1] = attr.getY(i)
    out[i * 3 + 2] = attr.getZ(i)
  }
  return out
}

/** Extract vec2 data via getX/Y — correct for both regular and interleaved BufferAttribute */
function extractAttrVec2(attr: THREE.BufferAttribute): Float32Array {
  const out = new Float32Array(attr.count * 2)
  for (let i = 0; i < attr.count; i++) {
    out[i * 2]     = attr.getX(i)
    out[i * 2 + 1] = attr.getY(i)
  }
  return out
}

/** Extract int vec4 (skin indices) as Uint16Array via getX/Y/Z/W */
function extractAttrInt4(attr: THREE.BufferAttribute): Uint16Array {
  const out = new Uint16Array(attr.count * 4)
  for (let i = 0; i < attr.count; i++) {
    out[i * 4]     = attr.getX(i)
    out[i * 4 + 1] = attr.getY(i)
    out[i * 4 + 2] = attr.getZ(i)
    out[i * 4 + 3] = attr.getW(i)
  }
  return out
}

/** Extract float vec4 (skin weights) via getX/Y/Z/W */
function extractAttrFloat4(attr: THREE.BufferAttribute): Float32Array {
  const out = new Float32Array(attr.count * 4)
  for (let i = 0; i < attr.count; i++) {
    out[i * 4]     = attr.getX(i)
    out[i * 4 + 1] = attr.getY(i)
    out[i * 4 + 2] = attr.getZ(i)
    out[i * 4 + 3] = attr.getW(i)
  }
  return out
}

// ─── USDA geometry tuple formatters ──────────────────────────────────────────

/** Format Float32Array of vec3s as USDA tuple list: (x, y, z), ... */
function fmtVec3(arr: Float32Array): string {
  const parts: string[] = []
  for (let i = 0; i < arr.length; i += 3) {
    parts.push(`(${arr[i]}, ${arr[i + 1]}, ${arr[i + 2]})`)
  }
  return parts.join(', ')
}

/** Format Float32Array of vec2s as USDA tuple list: (u, v), ... */
function fmtVec2(arr: Float32Array): string {
  const parts: string[] = []
  for (let i = 0; i < arr.length; i += 2) {
    parts.push(`(${arr[i]}, ${arr[i + 1]})`)
  }
  return parts.join(', ')
}

/**
 * Format UV coordinates for USDA texCoord2f, applying V-axis flip.
 *
 * GLTF 2.0 UVs have origin at upper-left (v=0 = top of image).
 * USD UsdUVTexture has origin at lower-left (v=0 = bottom of image).
 * Flipping V (v_usd = 1 - v_gltf) reconciles the two conventions so
 * textures sample the correct row of the PNG.
 */
function fmtVec2UV(arr: Float32Array): string {
  const parts: string[] = []
  for (let i = 0; i < arr.length; i += 2) {
    parts.push(`(${arr[i]}, ${1.0 - arr[i + 1]})`)
  }
  return parts.join(', ')
}

// ─── Skin weight normalization ────────────────────────────────────────────────

export function normalizeSkinWeights(
  indices: Uint16Array | Uint8Array,
  weights: Float32Array,
): { indices: Uint16Array; weights: Float32Array } {
  const outI = new Uint16Array(indices)
  const outW = new Float32Array(weights)
  const count = outW.length / 4
  for (let i = 0; i < count; i++) {
    const b = i * 4
    const sum = outW[b] + outW[b+1] + outW[b+2] + outW[b+3]
    if (sum < 1e-6) {
      outW[b] = 1.0
    } else if (Math.abs(sum - 1.0) > 1e-5) {
      outW[b] /= sum; outW[b+1] /= sum; outW[b+2] /= sum; outW[b+3] /= sum
    }
  }
  return { indices: outI, weights: outW }
}

export function extractGeometry(mesh: THREE.Mesh | THREE.SkinnedMesh): GeometryData {
  const geo = mesh.geometry
  const pos = geo.attributes.position as THREE.BufferAttribute
  const nrm = geo.attributes.normal   as THREE.BufferAttribute | undefined
  const uv  = geo.attributes.uv       as THREE.BufferAttribute | undefined
  const si  = geo.attributes.skinIndex  as THREE.BufferAttribute | undefined
  const sw  = geo.attributes.skinWeight as THREE.BufferAttribute | undefined

  const faceVertexIndices: number[] = []
  const faceVertexCounts: number[]  = []
  const groups: { faceStart: number; faceCount: number; materialIndex: number }[] = []

  const hasMultiMaterial = geo.groups && geo.groups.length > 0

  if (geo.index) {
    const idx = geo.index.array
    const rawGroups = hasMultiMaterial
      ? geo.groups
      : [{ start: 0, count: idx.length, materialIndex: 0 }]

    for (const g of rawGroups) {
      const faceStart = faceVertexCounts.length
      let faceCount = 0
      for (let i = g.start; i < g.start + g.count; i += 3) {
        const i0 = idx[i], i1 = idx[i + 1], i2 = idx[i + 2]
        // Skip degenerate triangles — two or more identical vertex indices.
        // These have zero area and can cause rendering artifacts in some USD viewers.
        if (i0 === i1 || i1 === i2 || i0 === i2) continue
        faceVertexIndices.push(i0, i1, i2)
        faceVertexCounts.push(3)
        faceCount++
      }
      if (hasMultiMaterial && faceCount > 0) {
        groups.push({ faceStart, faceCount, materialIndex: g.materialIndex ?? 0 })
      }
    }
  } else {
    // Non-indexed geometry — every 3 vertices form a triangle
    const rawGroups = hasMultiMaterial
      ? geo.groups
      : [{ start: 0, count: pos.count, materialIndex: 0 }]

    for (const g of rawGroups) {
      const faceStart = faceVertexCounts.length
      let faceCount = 0
      for (let i = g.start; i < g.start + g.count; i += 3) {
        faceVertexIndices.push(i, i + 1, i + 2)
        faceVertexCounts.push(3)
        faceCount++
      }
      if (hasMultiMaterial && faceCount > 0) {
        groups.push({ faceStart, faceCount, materialIndex: g.materialIndex ?? 0 })
      }
    }
  }

  const rawI = si ? extractAttrInt4(si) : new Uint16Array(pos.count * 4)
  const rawW = sw ? extractAttrFloat4(sw) : (() => { const w = new Float32Array(pos.count * 4); for (let i = 0; i < pos.count; i++) w[i * 4] = 1; return w })()
  const { indices: skinIndices, weights: skinWeights } = normalizeSkinWeights(rawI, rawW)

  return {
    points:            extractAttrVec3(pos),
    normals:           nrm ? extractAttrVec3(nrm) : null,
    uvs:               uv  ? extractAttrVec2(uv)  : null,
    faceVertexCounts,
    faceVertexIndices,
    groups,
    skinIndices,
    skinWeights,
  }
}

export function extractMaterialData(
  mat: THREE.Material,
  matIndex: number,
): { data: MaterialData; textures: TextureEntry[] } {
  const std  = mat as THREE.MeshStandardMaterial
  const phys = mat as THREE.MeshPhysicalMaterial
  const textures: TextureEntry[] = []

  // Register a texture slot — returns archive path if the slot has an image, else undefined.
  // Texture bytes are populated async in exportAvatarUSD.
  const slot = (tex: THREE.Texture | null | undefined, name: string): string | undefined => {
    if (!tex?.image) return undefined
    const p = `textures/mat_${matIndex}_${name}.png`
    textures.push({ archivePath: p, data: new Uint8Array(0) })
    return p
  }

  const emissive = std.emissive ?? new THREE.Color(0, 0, 0)
  const ei = std.emissiveIntensity ?? 0

  const data: MaterialData = {
    diffuseColor:       [std.color?.r ?? 1, std.color?.g ?? 1, std.color?.b ?? 1],
    roughness:          std.roughness   ?? 0.5,
    metallic:           std.metalness   ?? 0.0,
    emissiveColor:      [emissive.r * ei, emissive.g * ei, emissive.b * ei],
    opacity:            (std.transparent ?? false) ? (std.opacity ?? 1.0) : 1.0,
    clearcoat:          phys.clearcoat          ?? 0.0,
    clearcoatRoughness: phys.clearcoatRoughness ?? 0.0,
    ior:                phys.ior                ?? 1.5,
    diffuseMap:   slot(std.map,          'diffuse'),
    roughnessMap: slot(std.roughnessMap, 'roughness'),
    metallicMap:  slot(std.metalnessMap, 'metallic'),
    normalMap:    slot(std.normalMap,    'normal'),
    aoMap:        slot(std.aoMap,        'ao'),
    emissiveMap:  slot(std.emissiveMap,  'emissive'),
  }

  return { data, textures }
}

function serializeMaterial(data: MaterialData, matName: string, matPath: string, pad: string): string {
  const c3 = ([r, g, b]: [number, number, number]) => `(${r}, ${g}, ${b})`

  // colorTex: sRGB source (diffuse, emissive) — output is color3f
  const colorTex = (name: string, file: string, output: string) =>
    [`${pad}    def Shader "${name}" {`,
     `${pad}        uniform token info:id = "UsdUVTexture"`,
     `${pad}        asset inputs:file = @${file}@`,
     `${pad}        token inputs:wrapS = "repeat"`,
     `${pad}        token inputs:wrapT = "repeat"`,
     `${pad}        token inputs:sourceColorSpace = "sRGB"`,
     `${pad}        float2 inputs:st.connect = <${matPath}/UVReader.outputs:result>`,
     `${pad}        ${output}`,
     `${pad}    }`,
    ].join('\n')

  // dataTex: linear/raw source (roughness, metallic, AO) — no gamma correction
  const dataTex = (name: string, file: string, output: string) =>
    [`${pad}    def Shader "${name}" {`,
     `${pad}        uniform token info:id = "UsdUVTexture"`,
     `${pad}        asset inputs:file = @${file}@`,
     `${pad}        token inputs:wrapS = "repeat"`,
     `${pad}        token inputs:wrapT = "repeat"`,
     `${pad}        token inputs:sourceColorSpace = "raw"`,
     `${pad}        float2 inputs:st.connect = <${matPath}/UVReader.outputs:result>`,
     `${pad}        ${output}`,
     `${pad}    }`,
    ].join('\n')

  // normalTex: raw + scale/bias to remap [0,1] → [-1,1]
  const normalTex = (name: string, file: string) =>
    [`${pad}    def Shader "${name}" {`,
     `${pad}        uniform token info:id = "UsdUVTexture"`,
     `${pad}        asset inputs:file = @${file}@`,
     `${pad}        token inputs:wrapS = "repeat"`,
     `${pad}        token inputs:wrapT = "repeat"`,
     `${pad}        token inputs:sourceColorSpace = "raw"`,
     `${pad}        float4 inputs:scale = (2, 2, 2, 1)`,
     `${pad}        float4 inputs:bias = (-1, -1, -1, 0)`,
     `${pad}        float2 inputs:st.connect = <${matPath}/UVReader.outputs:result>`,
     `${pad}        float3 outputs:rgb`,
     `${pad}    }`,
    ].join('\n')

  const shaderLines = [
    `${pad}    def Shader "Shader" {`,
    `${pad}        uniform token info:id = "UsdPreviewSurface"`,
    data.diffuseMap
      ? `${pad}        color3f inputs:diffuseColor.connect = <${matPath}/DiffuseTex.outputs:rgb>`
      : `${pad}        color3f inputs:diffuseColor = ${c3(data.diffuseColor)}`,
    data.roughnessMap
      ? `${pad}        float inputs:roughness.connect = <${matPath}/RoughnessTex.outputs:g>`
      : `${pad}        float inputs:roughness = ${data.roughness}`,
    data.metallicMap
      ? `${pad}        float inputs:metallic.connect = <${matPath}/MetallicTex.outputs:b>`
      : `${pad}        float inputs:metallic = ${data.metallic}`,
    data.normalMap
      ? `${pad}        normal3f inputs:normal.connect = <${matPath}/NormalTex.outputs:rgb>`
      : '',
    data.aoMap
      ? `${pad}        float inputs:occlusion.connect = <${matPath}/AOTex.outputs:r>`
      : '',
    data.emissiveMap
      ? `${pad}        color3f inputs:emissiveColor.connect = <${matPath}/EmissiveTex.outputs:rgb>`
      : `${pad}        color3f inputs:emissiveColor = ${c3(data.emissiveColor)}`,
    `${pad}        float inputs:clearcoat = ${data.clearcoat}`,
    `${pad}        float inputs:clearcoatRoughness = ${data.clearcoatRoughness}`,
    `${pad}        float inputs:ior = ${data.ior}`,
    `${pad}        float inputs:opacity = ${data.opacity}`,
    `${pad}        token outputs:surface`,
    `${pad}    }`,
  ].filter(Boolean)

  const texNodes: string[] = []
  if (data.diffuseMap)   texNodes.push(colorTex('DiffuseTex',   data.diffuseMap,   'color3f outputs:rgb'))
  if (data.roughnessMap) texNodes.push(dataTex( 'RoughnessTex', data.roughnessMap, 'float outputs:g'))
  if (data.metallicMap)  texNodes.push(dataTex( 'MetallicTex',  data.metallicMap,  'float outputs:b'))
  if (data.normalMap)    texNodes.push(normalTex('NormalTex',   data.normalMap))
  if (data.aoMap)        texNodes.push(dataTex(  'AOTex',       data.aoMap,        'float outputs:r'))
  if (data.emissiveMap)  texNodes.push(colorTex('EmissiveTex',  data.emissiveMap,  'color3f outputs:rgb'))

  return [
    `${pad}def Material "${matName}" {`,
    `${pad}    token outputs:surface.connect = <${matPath}/Shader.outputs:surface>`,
    `${pad}    def Shader "UVReader" {`,
    `${pad}        uniform token info:id = "UsdPrimvarReader_float2"`,
    `${pad}        token inputs:varname = "st"`,
    `${pad}        float2 outputs:result`,
    `${pad}    }`,
    ...shaderLines,
    ...texNodes,
    `${pad}}`,
  ].join('\n')
}

export function serializeUSDA(
  skelComp: ExportComponent,
  meshComps: ExportComponent[],
  jointPaths: string[],
): { usda: string; textures: TextureEntry[] } {
  const skMesh   = skelComp.mesh as THREE.SkinnedMesh
  const skeleton = skMesh.skeleton
  skeleton.bones.forEach(b => b.updateMatrixWorld(true))

  // ── Pre-compute flat material list (one entry per slot, null included for index stability) ──
  type MatEntry = { matName: string; data: MaterialData } | null
  const matEntries: MatEntry[] = []
  const allTextures: TextureEntry[] = []

  for (const comp of meshComps) {
    const mats = Array.isArray(comp.mesh.material) ? comp.mesh.material : [comp.mesh.material]
    for (const mat of mats) {
      if (!mat) { matEntries.push(null); continue }
      const idx = matEntries.length
      const matName = `Mat_${idx}`
      const { data, textures } = extractMaterialData(mat, idx)
      allTextures.push(...textures)
      matEntries.push({ matName, data })
    }
  }

  // ── Header ────────────────────────────────────────────────────────────────
  const lines: string[] = [
    '#usda 1.0',
    '(',
    '    defaultPrim = "Root"',
    '    upAxis = "Y"',
    '    metersPerUnit = 1',
    ')',
    '',
    'def SkelRoot "Root" {',
    '',
  ]

  // ── Skeleton prim ─────────────────────────────────────────────────────────
  const jointsStr = jointPaths.map(p => `"${p}"`).join(', ')
  const bindStr   = skeleton.bones.map(b => formatMatrix4d(b.matrixWorld)).join(',\n        ')

  // Compute restTransforms LOCAL to the USD joint-path hierarchy parent — NOT
  // to the THREE.js bone.parent.
  //
  // After skeleton patches (skeletonPatcher.ts reparentPreservingWorld), some bones
  // may have a DIFFERENT THREE.js parent than what the joint paths encode.  Using
  // bone.matrix (relative to the patched parent) for restTransforms causes rest-world
  // ≠ bind-world for those joints, so USD viewers deform the mesh away from its bind
  // pose (Neck and Shoulders appear too high in Y).
  //
  // Fix: derive each joint's local rest transform as inv(jp_parent.matrixWorld) × bone.matrixWorld
  // using the JOINT-PATH parent.  This guarantees rest-world = bind-world for all joints.
  const boneByName = new Map<string, THREE.Bone>()
  skeleton.bones.forEach(b => boneByName.set(b.name, b))

  const restStr = skeleton.bones.map((b, bIdx) => {
    const jpPath  = jointPaths[bIdx]
    const parts   = jpPath.split('/')
    if (parts.length <= 1) {
      // Root joint: local = world
      return formatMatrix4d(b.matrixWorld)
    }
    const jpParentName = parts[parts.length - 2]
    const jpParent = boneByName.get(jpParentName)
    if (!jpParent) {
      return formatMatrix4d(b.matrixWorld)
    }
    // local = inv(jp_parent.matrixWorld) × bone.matrixWorld
    const invParent = new THREE.Matrix4().copy(jpParent.matrixWorld).invert()
    const localMat  = new THREE.Matrix4().multiplyMatrices(invParent, b.matrixWorld)
    return formatMatrix4d(localMat)
  }).join(',\n        ')

  lines.push(
    '    def Skeleton "Armature" {',
    `        uniform token[] joints = [${jointsStr}]`,
    '        uniform matrix4d[] bindTransforms = [',
    `        ${bindStr}`,
    '        ]',
    '        uniform matrix4d[] restTransforms = [',
    `        ${restStr}`,
    '        ]',
    '    }',
    '',
  )

  // ── Mesh prims ────────────────────────────────────────────────────────────
  let matOffset = 0
  meshComps.forEach((comp, meshIdx) => {
    const gd  = extractGeometry(comp.mesh)
    const mats = Array.isArray(comp.mesh.material) ? comp.mesh.material : [comp.mesh.material]
    const meshName       = `Mesh_${meshIdx}`
    const primaryMatName = `Mat_${matOffset}`

    lines.push(
      `    def Mesh "${meshName}" (`,
      '        prepend apiSchemas = ["SkelBindingAPI"]',
      '    ) {',
      `        point3f[] points = [${fmtVec3(gd.points)}]`,
    )
    if (gd.normals) lines.push(`        normal3f[] normals = [${fmtVec3(gd.normals)}]`)
    if (gd.uvs) {
      // Use faceVarying interpolation with explicit primvars:st:indices for broadest
      // USD viewer compatibility. faceVarying is the standard USD convention for UVs;
      // primvars:st:indices duplicates faceVertexIndices so each face-vertex looks up
      // the correct UV from the per-vertex array — equivalent to "vertex" interpolation
      // but handled correctly by all USD renderers including those that ignore seam
      // vertices in "vertex" mode.
      lines.push(
        `        texCoord2f[] primvars:st = [${fmtVec2UV(gd.uvs)}] (`,
        '            interpolation = "faceVarying"',
        '        )',
        `        int[] primvars:st:indices = [${gd.faceVertexIndices.join(', ')}]`,
      )
    }
    lines.push(
      `        int[] faceVertexCounts = [${gd.faceVertexCounts.join(', ')}]`,
      `        int[] faceVertexIndices = [${gd.faceVertexIndices.join(', ')}]`,
      '        int[] primvars:skel:jointIndices = [' + Array.from(gd.skinIndices).join(', ') + '] (',
      '            elementSize = 4',
      '            interpolation = "vertex"',
      '        )',
      '        float[] primvars:skel:jointWeights = [' + Array.from(gd.skinWeights).join(', ') + '] (',
      '            elementSize = 4',
      '            interpolation = "vertex"',
      '        )',
      '        matrix4d primvars:skel:geomBindTransform = ( (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1) )',
      '        rel skel:skeleton = </Root/Armature>',
    )

    if (gd.groups.length > 1) {
      // Multi-material: write GeomSubsets, one per group
      for (const g of gd.groups) {
        const subMat = `Mat_${matOffset + g.materialIndex}`
        const faceIdxs = Array.from({ length: g.faceCount }, (_, i) => g.faceStart + i).join(', ')
        lines.push(
          `        def GeomSubset "subset_${g.materialIndex}" {`,
          '            uniform token elementType = "face"',
          '            uniform token familyName = "materialBind"',
          `            int[] indices = [${faceIdxs}]`,
          `            rel material:binding = </Root/Materials/${subMat}>`,
          '        }',
        )
      }
    } else {
      lines.push(`        rel material:binding = </Root/Materials/${primaryMatName}>`)
    }

    lines.push('    }', '')
    matOffset += mats.filter(Boolean).length
  })

  // ── Materials scope ───────────────────────────────────────────────────────
  const realMats = matEntries.filter((e): e is { matName: string; data: MaterialData } => e !== null)
  if (realMats.length > 0) {
    lines.push('    def Scope "Materials" {')
    for (const { matName, data } of realMats) {
      const matPath = `/Root/Materials/${matName}`
      lines.push(serializeMaterial(data, matName, matPath, '        '))
    }
    lines.push('    }')
  }

  lines.push('}')
  return { usda: lines.join('\n'), textures: allTextures }
}

export function packUSDZ(usda: string, textures: TextureEntry[]): ArrayBuffer {
  const enc = new TextEncoder()
  const ALIGN = 64

  const files: { name: Uint8Array; data: Uint8Array }[] = [
    { name: enc.encode('avatar.usda'), data: enc.encode(usda) },
    ...textures.map(t => ({ name: enc.encode(t.archivePath), data: t.data })),
  ]

  // ── Pass 1: compute local header offsets ───────────────────────────────────
  const entries: { name: Uint8Array; data: Uint8Array; crc: number; localOffset: number; extraLen: number }[] = []
  let pos = 0
  for (const f of files) {
    // Local file header = 30 bytes + name + extra.
    // File data must start at a multiple of ALIGN.
    const headerBase = pos + 30 + f.name.length
    const extraLen = (ALIGN - (headerBase % ALIGN)) % ALIGN
    entries.push({ ...f, crc: crc32(f.data), localOffset: pos, extraLen })
    pos += 30 + f.name.length + extraLen + f.data.length
  }

  const cdOffset = pos
  const cdSize = entries.reduce((s, e) => s + 46 + e.name.length, 0)
  const buf = new ArrayBuffer(cdOffset + cdSize + 22)
  const dv  = new DataView(buf)
  const u8  = new Uint8Array(buf)

  const w16 = (o: number, v: number) => dv.setUint16(o, v, true)
  const w32 = (o: number, v: number) => dv.setUint32(o, v, true)

  // ── Pass 2: write local headers + file data ───────────────────────────────
  pos = 0
  for (const e of entries) {
    w32(pos,      0x04034b50)
    w16(pos + 4,  20)             // version needed
    w16(pos + 6,  0)              // flags
    w16(pos + 8,  0)              // compression: stored
    w16(pos + 10, 0)              // mod time
    w16(pos + 12, 0)              // mod date
    w32(pos + 14, e.crc)
    w32(pos + 18, e.data.length)  // compressed size
    w32(pos + 22, e.data.length)  // uncompressed size
    w16(pos + 26, e.name.length)
    w16(pos + 28, e.extraLen)
    u8.set(e.name, pos + 30)
    pos += 30 + e.name.length + e.extraLen
    u8.set(e.data, pos)
    pos += e.data.length
  }

  // ── Pass 3: central directory ─────────────────────────────────────────────
  for (const e of entries) {
    w32(pos,      0x02014b50)
    w16(pos + 4,  20)             // version made by
    w16(pos + 6,  20)             // version needed
    w16(pos + 8,  0)              // flags
    w16(pos + 10, 0)              // compression
    w16(pos + 12, 0)              // mod time
    w16(pos + 14, 0)              // mod date
    w32(pos + 16, e.crc)
    w32(pos + 20, e.data.length)
    w32(pos + 24, e.data.length)
    w16(pos + 28, e.name.length)
    w16(pos + 30, 0)              // extra
    w16(pos + 32, 0)              // comment
    w16(pos + 34, 0)              // disk start
    w16(pos + 36, 0)              // internal attrs
    w32(pos + 38, 0)              // external attrs
    w32(pos + 42, e.localOffset)
    u8.set(e.name, pos + 46)
    pos += 46 + e.name.length
  }

  // ── End of central directory ──────────────────────────────────────────────
  w32(pos,      0x06054b50)
  w16(pos + 4,  0)
  w16(pos + 6,  0)
  w16(pos + 8,  entries.length)
  w16(pos + 10, entries.length)
  w32(pos + 12, cdSize)
  w32(pos + 16, cdOffset)
  w16(pos + 20, 0)

  return buf
}

async function textureToUint8Array(texture: THREE.Texture): Promise<Uint8Array | null> {
  const img = texture.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | null
  if (!img) return null
  const w = ('naturalWidth'  in img ? img.naturalWidth  : img.width)  || 512
  const h = ('naturalHeight' in img ? img.naturalHeight : img.height) || 512
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(img as CanvasImageSource, 0, 0)
  return new Promise(resolve => {
    canvas.toBlob(blob => {
      if (!blob) { resolve(null); return }
      blob.arrayBuffer().then(buf => resolve(new Uint8Array(buf)))
    }, 'image/png')
  })
}

export async function exportAvatarUSD(
  formatted: ExportComponent[],
  avatarName: string,
  skeletonData?: { boneNames: string[]; bones: Record<string, { parent: string | null }> },
): Promise<{ blob: Blob; filename: string }> {
  const skelComp = formatted.find(c => c.id === 'skeleton')
  if (!skelComp) throw new Error('[usdaExporter] No skeleton component found')

  const meshComps = formatted.filter(c => c.id !== 'skeleton')
  const skeleton  = (skelComp.mesh as THREE.SkinnedMesh).skeleton

  // Build joint paths from skeletonData when available — the Mixamo GLB's
  // SkinnedMesh skeleton stores anonymous (empty-named) internal bones;
  // the actual named nodes are separate scene-graph objects captured in
  // skeletonData.  Fall back to walking the skeleton bone hierarchy only
  // if skeletonData was not provided.
  const jointPaths = skeletonData
    ? buildJointPathsFromData(skeletonData.boneNames, skeletonData.bones)
    : buildJointPaths(skeleton.bones)

  const { usda, textures } = serializeUSDA(skelComp, meshComps, jointPaths)

  // Build path → THREE.Texture map so we can fill texture bytes async
  const texMap = new Map<string, THREE.Texture>()
  let matIdx = 0
  for (const comp of meshComps) {
    const mats = Array.isArray(comp.mesh.material) ? comp.mesh.material : [comp.mesh.material]
    for (const mat of mats) {
      if (!mat) { matIdx++; continue }
      const std = mat as THREE.MeshStandardMaterial
      for (const [tex, name] of [
        [std.map,          'diffuse'],
        [std.roughnessMap, 'roughness'],
        [std.metalnessMap, 'metallic'],
        [std.normalMap,    'normal'],
        [std.aoMap,        'ao'],
        [std.emissiveMap,  'emissive'],
      ] as [THREE.Texture | null | undefined, string][]) {
        if (tex?.image) texMap.set(`textures/mat_${matIdx}_${name}.png`, tex)
      }
      matIdx++
    }
  }

  // Fill texture bytes (async canvas decode)
  for (const entry of textures) {
    const tex = texMap.get(entry.archivePath)
    if (!tex) continue
    const bytes = await textureToUint8Array(tex)
    if (bytes) entry.data = bytes
  }

  const zip  = packUSDZ(usda, textures.filter(t => t.data.length > 0))
  const safe = avatarName.replace(/[^a-z0-9_\-]/gi, '_')
  return {
    blob:     new Blob([zip], { type: 'model/vnd.usdz+zip' }),
    filename: `${safe}.usdz`,
  }
}
