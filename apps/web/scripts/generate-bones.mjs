/**
 * Regenerate lib/mixamoBones.ts from the skeleton GLB.
 * Usage:  npm run generate:bones
 *         node scripts/generate-bones.mjs
 *
 * Run this whenever public/models/skeleton/mixamo_skel.glb is updated.
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const loader = new GLTFLoader()
const modelPath = path.join(__dirname, '..', 'public', 'models', 'skeleton', 'mixamo_skel.glb')
const outputPath = path.join(__dirname, '..', 'lib', 'mixamoBones.ts')

const buffer = fs.readFileSync(modelPath)
const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)

loader.parse(arrayBuffer, '', (gltf) => {
  gltf.scene.updateMatrixWorld(true)

  // Discover all bones from the Armature node — the GLB is the single source of truth.
  const armature = gltf.scene.getObjectByName('Armature')
  if (!armature) { console.error('Armature not found in GLB'); process.exit(1) }

  const boneNames = []
  armature.traverse(obj => {
    if (obj !== armature && obj.name) boneNames.push(obj.name)
  })

  const entries = boneNames.map((n, i) => {
    const comma = i < boneNames.length - 1 ? ',' : ','
    return `  '${n}'${comma}`
  }).join('\n')

  const content = `/**
 * Canonical Mixamo humanoid bone name list.
 *
 * SOURCE OF TRUTH: public/models/skeleton/mixamo_skel.glb
 *
 * This file is generated — do not edit by hand.
 * To regenerate after updating the skeleton GLB run:
 *   npm run generate:bones
 */

// prettier-ignore
export const MIXAMO_BONES = [
${entries}
] as const

export type MixamoBone = (typeof MIXAMO_BONES)[number]
`

  fs.writeFileSync(outputPath, content, 'utf8')
  console.log(`✓ Written ${boneNames.length} bones to lib/mixamoBones.ts`)
}, err => { console.error(err); process.exit(1) })
