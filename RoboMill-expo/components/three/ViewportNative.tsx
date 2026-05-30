// RoboMill-expo/components/three/ViewportNative.tsx
import { Canvas } from '@react-three/fiber/native';
import { Suspense } from 'react';
import { StyleSheet, View } from 'react-native';

// @react-three/drei/native exports OrbitControls and useGLTF without DOM dependencies
import { OrbitControls, useGLTF } from '@react-three/drei/native';

const SKELETON_URL = `${process.env.EXPO_PUBLIC_API_URL}/models/skeleton/mixamo_skel.glb`;

function SkeletonMesh() {
  const { scene } = useGLTF(SKELETON_URL);
  return <primitive object={scene} />;
}

function Scene() {
  return (
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[2, 4, 2]} intensity={1} />
      <Suspense fallback={null}>
        <SkeletonMesh />
      </Suspense>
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
