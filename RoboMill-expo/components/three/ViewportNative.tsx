// RoboMill-expo/components/three/ViewportNative.tsx
import { OrbitControls, useGLTF } from '@react-three/drei/native';
import { Canvas } from '@react-three/fiber/native';
import { Suspense } from 'react';
import { StyleSheet, View } from 'react-native';
import { type BitInstance, useAvatarStore } from '@lib/avatarStore';
import { getBitModelUrl } from '../../lib/bitUrlRegistry';

const SKELETON_URL = `${process.env.EXPO_PUBLIC_API_URL}/models/skeleton/mixamo_skel.glb`;

function SkeletonMesh() {
  const { scene } = useGLTF(SKELETON_URL);
  return <primitive object={scene} />;
}

function BitMesh({ bit }: { bit: BitInstance }) {
  const { scene } = useGLTF(getBitModelUrl(bit.bitId)!);
  const selectInstance = useAvatarStore((s) => s.selectInstance);

  return (
    <group
      position={bit.transform.position}
      rotation={bit.transform.rotation}
      scale={bit.transform.scale}
      onClick={() => selectInstance(bit.id)}
    >
      <primitive object={scene.clone()} />
    </group>
  );
}

function BitWithUrl({ bit }: { bit: BitInstance }) {
  const modelUrl = getBitModelUrl(bit.bitId);
  if (!modelUrl) return null;
  return (
    <Suspense fallback={null}>
      <BitMesh bit={bit} />
    </Suspense>
  );
}

function Scene() {
  const bits = useAvatarStore((s) => s.placedBits);

  return (
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[2, 4, 2]} intensity={1} />
      <Suspense fallback={null}>
        <SkeletonMesh />
      </Suspense>
      {bits.map((bit) => (
        <BitWithUrl key={bit.id} bit={bit} />
      ))}
      <OrbitControls />
    </>
  );
}

export function ViewportNative() {
  return (
    <View style={styles.container}>
      <Canvas camera={{ position: [0, 1, 3], fov: 50 }}>
        <Scene />
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0a' },
});
