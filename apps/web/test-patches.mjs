import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { readFileSync } from 'fs'

const loader = new GLTFLoader()
const buf = readFileSync('/Users/greg/Projects/RoboMill/RoboMill-app/public/models/skeleton/mixamo_skel.glb')
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)

loader.parse(ab, '', gltf => {
  const boneMap = new Map()
  gltf.scene.traverse(obj => boneMap.set(obj.name, obj))

  const resolveChest = m => {
    for (const n of ['Spine1', 'Spine2', 'Chest']) {
      const b = m.get(n); if (b) return b
    }
    return null
  }

  const neck = boneMap.get('Neck')
  const chest = resolveChest(boneMap)

  console.log('Neck found:', !!neck, '  current parent:', neck?.parent?.name)
  console.log('Chest resolved:', chest?.name)
  console.log('Neck already under Chest?', neck?.parent === chest)

  if (neck && chest && neck.parent !== chest) {
    // Simulate reparentPreservingWorld (just the attach part)
    neck.updateWorldMatrix(true, false)
    chest.updateWorldMatrix(true, false)
    chest.attach(neck)
    console.log('After attach, Neck parent:', neck.parent?.name)
  }

  const sameNeck = boneMap.get('Neck')
  console.log('boneMap.get(Neck) parent after:', sameNeck?.parent?.name)
  console.log('Same object?', sameNeck === neck)
}, err => console.error('Error:', err))
