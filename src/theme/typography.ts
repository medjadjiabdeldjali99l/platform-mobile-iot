import { Platform } from 'react-native';

const sans = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default: 'System',
}) as string;

const mono = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
}) as string;

export const typography = {
  family: { sans, mono },
  size: {
    xs: 11,
    sm: 13,
    base: 15,
    md: 16,
    lg: 18,
    xl: 22,
    '2xl': 28,
    '3xl': 36,
    '4xl': 48,
    display: 64,
  },
  weight: {
    regular: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },
  // Track-out for ALL-CAPS labels (industrial / instrument panel feel)
  letterSpacing: {
    tight: -0.4,
    normal: 0,
    wide: 0.5,
    wider: 1.5,
  },
} as const;
