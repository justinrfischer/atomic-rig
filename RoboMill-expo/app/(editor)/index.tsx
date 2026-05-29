import { StyleSheet, Text, View } from 'react-native';

export default function EditorScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Viewport coming in Task 5</Text>
    </View>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0a', justifyContent: 'center', alignItems: 'center' },
  text: { color: '#555' },
});
