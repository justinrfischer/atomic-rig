import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BitCard } from '../../components/catalog/BitCard';
import { CategoryChips } from '../../components/catalog/CategoryChips';
import { useApiClient } from '../../lib/apiClient';
import { registerBitUrl, resolveModelUrl } from '../../lib/bitUrlRegistry';
import { useAvatarStore } from '@lib/avatarStore';

interface CatalogBit {
  id: string;
  name: string;
  category: string;
  model_path: string;
  thumbnail_path?: string;
}

export default function CatalogScreen() {
  const [bits, setBits] = useState<CatalogBit[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const { apiFetch, apiUrl } = useApiClient();
  const placeBit = useAvatarStore((s) => s.placeBit);
  const router = useRouter();

  useEffect(() => {
    apiFetch('/api/bits/catalog')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(({ bits: data }: { bits: CatalogBit[] }) => {
        if (Array.isArray(data)) setBits(data);
      })
      .catch(() => Alert.alert('Error', 'Could not load catalog. Is the dev server running?'))
      .finally(() => setLoading(false));
  }, []);

  const filtered = bits.filter((b) => {
    const matchSearch = b.name.toLowerCase().includes(search.toLowerCase());
    const matchCat = category === 'All' || b.category === category;
    return matchSearch && matchCat;
  });

  function handleAdd(bit: CatalogBit) {
    const modelUrl = resolveModelUrl(bit.model_path, apiUrl);
    registerBitUrl(bit.id, modelUrl);
    placeBit(bit.id, 'Hips');
    router.replace('/(editor)/');
  }

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.search}
        placeholder="Search bits…"
        placeholderTextColor="#555"
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
      />
      <CategoryChips selected={category} onSelect={setCategory} />
      {loading ? (
        <ActivityIndicator color="#6366f1" style={styles.loader} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          numColumns={2}
          renderItem={({ item }) => (
            <BitCard
              name={item.name}
              thumbnailUrl={item.thumbnail_path}
              onPress={() => handleAdd(item)}
            />
          )}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty}>No bits found</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0a', paddingTop: 8 },
  search: {
    marginHorizontal: 12, marginBottom: 4, padding: 12,
    backgroundColor: '#1a1a1a', borderRadius: 10, color: '#fff', fontSize: 15,
  },
  list: { padding: 6 },
  loader: { marginTop: 40 },
  empty: { color: '#555', textAlign: 'center', marginTop: 40 },
});
