import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const loader = new GLTFLoader();
const modelPath = path.join(__dirname, 'public', 'models', 'skeleton', 'mixamo_skel.glb');

// Read file as buffer
const buffer = fs.readFileSync(modelPath);
const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);

loader.parse(
  arrayBuffer,
  '',
  (gltf) => {
    console.log('=== Reference Pose Bone Analysis ===\n');
    
    const leftBones = [];
    const rightBones = [];
    
    gltf.scene.traverse((obj) => {
      if (obj.name.startsWith('Left')) leftBones.push(obj);
      if (obj.name.startsWith('Right')) rightBones.push(obj);
    });
    
    // Compare matching bones
    const bonePairs = [
      ['LeftShoulder', 'RightShoulder'],
      ['LeftArm', 'RightArm'],
      ['LeftForeArm', 'RightForeArm'],
      ['LeftHand', 'RightHand'],
      ['LeftUpLeg', 'RightUpLeg'],
      ['LeftLeg', 'RightLeg'],
      ['LeftFoot', 'RightFoot']
    ];
    
    bonePairs.forEach(([left, right]) => {
      const leftBone = leftBones.find(b => b.name === left);
      const rightBone = rightBones.find(b => b.name === right);
      
      if (leftBone && rightBone) {
        const leftQuat = new THREE.Quaternion();
        const rightQuat = new THREE.Quaternion();
        leftBone.getWorldQuaternion(leftQuat);
        rightBone.getWorldQuaternion(rightQuat);
        
        console.log(`\n${left} <-> ${right}:`);
        console.log(`  Left  Quat: (${leftQuat.x.toFixed(4)}, ${leftQuat.y.toFixed(4)}, ${leftQuat.z.toFixed(4)}, ${leftQuat.w.toFixed(4)})`);
        console.log(`  Right Quat: (${rightQuat.x.toFixed(4)}, ${rightQuat.y.toFixed(4)}, ${rightQuat.z.toFixed(4)}, ${rightQuat.w.toFixed(4)})`);
        
        // Calculate the delta quaternion: rightBone = leftBone * delta
        // So: delta = leftBone^-1 * rightBone
        const leftInv = leftQuat.clone().invert();
        const delta = leftInv.multiply(rightQuat.clone());
        console.log(`  Delta Quat: (${delta.x.toFixed(4)}, ${delta.y.toFixed(4)}, ${delta.z.toFixed(4)}, ${delta.w.toFixed(4)})`);
        
        // Convert to euler for readability
        const deltaEuler = new THREE.Euler().setFromQuaternion(delta);
        console.log(`  Delta Euler (rad): (${deltaEuler.x.toFixed(4)}, ${deltaEuler.y.toFixed(4)}, ${deltaEuler.z.toFixed(4)})`);
        console.log(`  Delta Euler (deg): (${(deltaEuler.x * 180 / Math.PI).toFixed(1)}°, ${(deltaEuler.y * 180 / Math.PI).toFixed(1)}°, ${(deltaEuler.z * 180 / Math.PI).toFixed(1)}°)`);
      }
    });
    
    process.exit(0);
  },
  undefined,
  (error) => {
    console.error('Error loading skeleton:', error);
    process.exit(1);
  }
);
