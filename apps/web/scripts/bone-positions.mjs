/**
 * Utility: Print T-pose world positions for all bones found in mixamo_skel.glb.
 * Bone list is discovered dynamically from the Armature node — no hardcoded array.
 *
 * Run from RoboMill-app/:
 *   node scripts/bone-positions.mjs            — print JSON of all bone positions
 *   npm run generate:bones                     — regenerate lib/mixamoBones.ts
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const loader = new GLTFLoader()
const modelPath = path.join(__dirname, '..', 'public', 'models', 'skeleton', 'mixamo_skel.glb')
const buffer = fs.readFileSync(modelPath)
const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)

loader.parse(arrayBuffer, '', (gltf) => {
  gltf.scene.updateMatrixWorld(true)
  const wp = new THREE.Vector3()
  const result = {}

  // Find the Armature root — everything under it is a bone.
  // This avoids any hardcoded name list; the GLB is the single source of truth.
  const armature = gltf.scene.getObjectByName('Armature')
  if (!armature) { console.error('Armature not found in GLB'); process.exit(1) }

  armature.traverse(obj => {
    if (!obj.name || obj === armature) return
    obj.getWorldPosition(wp)
    result[obj.name] = [
      parseFloat(wp.x.toFixed(3)),
      parseFloat(wp.y.toFixed(3)),
      parseFloat(wp.z.toFixed(3)),
    ]
  })

  console.log(JSON.stringify(result, null, 2))
}, err => console.error(err))
