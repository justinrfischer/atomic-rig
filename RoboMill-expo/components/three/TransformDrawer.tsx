// RoboMill-expo/components/three/TransformDrawer.tsx
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useAvatarStore } from '@lib/avatarStore';

interface AxisRowProps {
  label: string;
  values: [number, number, number];
  onChange: (values: [number, number, number]) => void;
}

function AxisRow({ label, values, onChange }: AxisRowProps) {
  function updateAxis(index: number, text: string) {
    const num = parseFloat(text);
    if (isNaN(num)) return;
    const next = [...values] as [number, number, number];
    next[index] = num;
    onChange(next);
  }

  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      {(['X', 'Y', 'Z'] as const).map((axis, i) => (
        <View key={axis} style={styles.axisGroup}>
          <Text style={styles.axisLabel}>{axis}</Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            defaultValue={String(parseFloat(values[i].toFixed(3)))}
            onEndEditing={(e) => updateAxis(i, e.nativeEvent.text)}
          />
        </View>
      ))}
    </View>
  );
}

export function TransformDrawer() {
  const selectedId = useAvatarStore((s) => s.selectedInstanceId);
  const bits = useAvatarStore((s) => s.placedBits);
  const updatePosition = useAvatarStore((s) => s.updateBitPosition);
  const updateRotation = useAvatarStore((s) => s.updateBitRotation);
  const updateScale = useAvatarStore((s) => s.updateBitScale);

  const translateY = useRef(new Animated.Value(220)).current;
  const [visible, setVisible] = useState(false);
  const pendingDismiss = useRef(false);

  const bit = bits.find((b) => b.id === selectedId);

  useEffect(() => {
    if (bit) {
      pendingDismiss.current = false;  // cancel any pending dismiss
      setVisible(true);
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        bounciness: 4,
      }).start();
    } else {
      pendingDismiss.current = true;
      Animated.spring(translateY, {
        toValue: 220,
        useNativeDriver: true,
        bounciness: 4,
      }).start(() => {
        if (pendingDismiss.current) setVisible(false);
      });
    }
  }, [bit]);

  if (!visible) return null;

  return (
    <Animated.View style={[styles.drawer, { transform: [{ translateY }] }]}>
      <View style={styles.handle} />
      {bit && (
        <React.Fragment key={bit.id}>
          <AxisRow
            label="Position"
            values={bit.transform.position}
            onChange={(v) => updatePosition(bit.id, v)}
          />
          <AxisRow
            label="Rotation"
            values={bit.transform.rotation}
            onChange={(v) => updateRotation(bit.id, v)}
          />
          <AxisRow
            label="Scale"
            values={bit.transform.scale}
            onChange={(v) => updateScale(bit.id, v)}
          />
        </React.Fragment>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  drawer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#111',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 16,
    paddingBottom: 36,
  },
  handle: {
    width: 40, height: 4, backgroundColor: '#333',
    borderRadius: 2, alignSelf: 'center', marginBottom: 16,
  },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  rowLabel: { color: '#888', fontSize: 11, fontWeight: '600', width: 56 },
  axisGroup: { flex: 1, flexDirection: 'row', alignItems: 'center', marginHorizontal: 2 },
  axisLabel: { color: '#555', fontSize: 9, marginRight: 3, fontWeight: '700' },
  input: {
    flex: 1, backgroundColor: '#1c1c1c', color: '#fff',
    padding: 6, borderRadius: 6, fontSize: 12, textAlign: 'center',
  },
});
