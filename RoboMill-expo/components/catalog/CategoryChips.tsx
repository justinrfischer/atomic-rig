import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

const CATEGORIES = ['All', 'head', 'torso', 'arms', 'legs', 'accessories', 'details'];
const LABELS: Record<string, string> = {
  All: 'All', head: 'Head', torso: 'Torso',
  arms: 'Arms', legs: 'Legs', accessories: 'Accessories', details: 'Details',
};

interface CategoryChipsProps {
  selected: string;
  onSelect: (category: string) => void;
}

export function CategoryChips({ selected, onSelect }: CategoryChipsProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.container}
    >
      {CATEGORIES.map((cat) => (
        <Pressable
          key={cat}
          style={[styles.chip, selected === cat && styles.chipActive]}
          onPress={() => onSelect(cat)}
        >
          <Text style={[styles.text, selected === cat && styles.textActive]}>
            {LABELS[cat]}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: '#1a1a1a' },
  chipActive: { backgroundColor: '#6366f1' },
  text: { color: '#888', fontSize: 13, fontWeight: '500' },
  textActive: { color: '#fff' },
});
