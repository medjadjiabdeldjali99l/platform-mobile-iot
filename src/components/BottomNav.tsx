import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { colors, spacing, typography } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Item = {
  key: keyof RootStackParamList;
  label: string;
};

const ITEMS: Item[] = [
  { key: 'Dashboard', label: 'Home' },
  { key: 'CameraControl', label: 'Camera' },
  { key: 'Cadence', label: 'Cadence' },
  { key: 'History', label: 'History' },
];

export function BottomNav() {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute();

  return (
    <View style={styles.bar}>
      {ITEMS.map((it) => {
        const active = route.name === it.key;
        return (
          <Pressable
            key={it.key}
            onPress={() => {
              if (active) return;
              nav.navigate(it.key as never);
            }}
            style={({ pressed }) => [
              styles.item,
              pressed && { backgroundColor: colors.surfacePressed },
            ]}
          >
            <Text style={[styles.label, active && styles.labelActive]}>
              {it.label.toUpperCase()}
            </Text>
            <View
              style={[styles.indicator, active && styles.indicatorActive]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  item: {
    flex: 1,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: typography.family.sans,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    color: colors.textMuted,
    letterSpacing: typography.letterSpacing.wider,
  },
  labelActive: {
    color: colors.primary,
  },
  indicator: {
    marginTop: 4,
    width: 18,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'transparent',
  },
  indicatorActive: {
    backgroundColor: colors.primary,
  },
});
