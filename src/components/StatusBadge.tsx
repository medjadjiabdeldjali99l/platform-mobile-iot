import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing, typography } from '../theme';

type Tone = 'online' | 'offline' | 'running' | 'paused' | 'anomaly' | 'neutral';

const TONE: Record<Tone, { dot: string; text: string; bg: string }> = {
  online:   { dot: colors.online,  text: colors.online,  bg: 'rgba(63,185,80,0.10)' },
  offline:  { dot: colors.offline, text: colors.textSecondary, bg: colors.surfaceElevated },
  running:  { dot: colors.primary, text: colors.primary, bg: colors.primaryFaint },
  paused:   { dot: colors.warning, text: colors.warning, bg: 'rgba(227,179,65,0.10)' },
  anomaly:  { dot: colors.anomaly, text: colors.anomaly, bg: 'rgba(248,81,73,0.12)' },
  neutral:  { dot: colors.textMuted, text: colors.textSecondary, bg: colors.surfaceElevated },
};

type Props = {
  label: string;
  tone?: Tone;
};

export function StatusBadge({ label, tone = 'neutral' }: Props) {
  const palette = TONE[tone];
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      <View style={[styles.dot, { backgroundColor: palette.dot }]} />
      <Text style={[styles.label, { color: palette.text }]}>{label.toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radius.full,
    alignSelf: 'flex-start',
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: radius.full,
    marginRight: spacing.sm,
  },
  label: {
    fontFamily: typography.family.sans,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    letterSpacing: typography.letterSpacing.wider,
  },
});
