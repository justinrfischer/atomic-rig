import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const loader = new GLTFLoader();
const modelPath = path.join(__dirname, '..', 'public', 'models', 'skeleton', 'mixamo_skel.glb');
const buffer = fs.readFileSync(modelPath);
const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);

loader.parse(arrayBuffer, '', (gltf) => {
  const boneNames = [
    'Hips','Spine','Spine1','Spine2','Neck','Head','HeadTop_End',
    'LeftShoulder','LeftArm','LeftForeArm','LeftHand',
    'RightShoulder','RightArm','RightForeArm','RightHand',
    'LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase',
    'RightUpLeg','RightLeg','RightFoot','RightToeBase'
  ];

  const found = {};
  gltf.scene.traverse(obj => { if (boneNames.includes(obj.name)) found[obj.name] = obj; });

  console.log('=== Bone World Positions (T-pose) ===');
  const wp = new THREE.Vector3();
  for (const name of boneNames) {
    if (found[name]) {
      found[name].getWorldPosition(wp);
      console.log(`${name.padEnd(20)} (${wp.x.toFixed(4)}, ${wp.y.toFixed(4)}, ${wp.z.toFixed(4)})`);
    }
  }

  console.log('\n=== Key Segment Lengths ===');
  const pairs = [
    ['LeftArm','LeftForeArm','upper arm'],
    ['LeftForeArm','LeftHand','forearm'],
    ['LeftUpLeg','LeftLeg','thigh'],
    ['LeftLeg','LeftFoot','shin'],
    ['Spine','Spine2','torso height'],
    ['Hips','LeftUpLeg','hip-to-leg offset'],
    ['Head','HeadTop_End','head height'],
    ['LeftArm','RightArm','shoulder width (arm-to-arm)'],
    ['LeftShoulder','RightShoulder','shoulder span'],
  ];
  for (const [a, b, label] of pairs) {
    if (found[a] && found[b]) {
      const pa = new THREE.Vector3();
      const pb = new THREE.Vector3();
      found[a].getWorldPosition(pa);
      found[b].getWorldPosition(pb);
      console.log(`${label.padEnd(32)} ${pa.distanceTo(pb).toFixed(4)} units`);
    }
  }

  process.exit(0);
}, undefined, e => { console.error(e); process.exit(1); });
