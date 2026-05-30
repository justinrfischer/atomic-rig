import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

interface BitCardProps {
  name: string;
  thumbnailUrl?: string;
  onPress: () => void;
}

export function BitCard({ name, thumbnailUrl, onPress }: BitCardProps) {
  return (
    <Pressable style={styles.card} onPress={onPress}>
      {thumbnailUrl ? (
        <Image source={{ uri: thumbnailUrl }} style={styles.image} />
      ) : (
        <View style={[styles.image, styles.placeholder]} />
      )}
      <Text style={styles.name} numberOfLines={2}>
        {name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, margin: 6, backgroundColor: '#1a1a1a', borderRadius: 10, overflow: 'hidden' },
  image: { width: '100%', aspectRatio: 1 },
  placeholder: { backgroundColor: '#2a2a2a' },
  name: { color: '#ccc', fontSize: 12, padding: 8, lineHeight: 16 },
});
