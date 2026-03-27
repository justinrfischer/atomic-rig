import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const modelPath = path.join(__dirname, '../public/models/skeleton/mixamo_skel.glb')
const buffer = fs.readFileSync(modelPath)
const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
const loader = new GLTFLoader()

loader.parse(arrayBuffer, '', (gltf) => {
  gltf.scene.updateMatrixWorld(true)

  const legBones = ['Hips', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'LeftToe_End']
  const boneMap = {}
  gltf.scene.traverse(obj => {
    if (legBones.includes(obj.name)) boneMap[obj.name] = obj
  })

  console.log('Leg bone data:\n')
  for (const name of legBones) {
    const bone = boneMap[name]
    if (!bone) { console.log(`  ${name}: NOT FOUND`); continue }
    const wp = new THREE.Vector3()
    bone.getWorldPosition(wp)
    const lp = bone.position
    console.log(`${name}`)
    console.log(`  world:  (${wp.x.toFixed(2)}, ${wp.y.toFixed(2)}, ${wp.z.toFixed(2)})`)
    console.log(`  local:  (${lp.x.toFixed(2)}, ${lp.y.toFixed(2)}, ${lp.z.toFixed(2)})  len=${lp.length().toFixed(2)}`)
  }

  // Derive segment lengths: distance from bone A world pos to bone B world pos
  console.log('\nSegment lengths (world distance between joints):')
  const pairs = [
    ['LeftUpLeg', 'LeftLeg'],
    ['LeftLeg', 'LeftFoot'],
    ['LeftFoot', 'LeftToeBase'],
    ['LeftToeBase', 'LeftToe_End'],
  ]
  for (const [a, b] of pairs) {
    const bA = boneMap[a], bB = boneMap[b]
    if (!bA || !bB) continue
    const wA = new THREE.Vector3(), wB = new THREE.Vector3()
    bA.getWorldPosition(wA)
    bB.getWorldPosition(wB)
    console.log(`  ${a} → ${b}: ${wA.distanceTo(wB).toFixed(2)}`)
  }

  process.exit(0)
}, undefined, err => { console.error(err); process.exit(1) })
