// RoboMill-expo/app/(editor)/index.tsx
import { StyleSheet, View } from 'react-native';
import { ViewportNative } from '../../components/three/ViewportNative';

export default function EditorScreen() {
  return (
    <View style={styles.container}>
      <ViewportNative />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0a' },
});
