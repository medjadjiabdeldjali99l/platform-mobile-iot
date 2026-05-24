export const colors = {
  // Surfaces (darkest → most elevated)
  bg: '#0A0E14',
  surface: '#141A22',
  surfaceElevated: '#1C242F',
  surfacePressed: '#232E3B',

  // Borders
  border: '#27313E',
  borderStrong: '#3A4555',

  // Text
  text: '#E6EDF3',
  textSecondary: '#9AA5B1',
  textMuted: '#6B7785',
  textInverse: '#0A0E14',

  // Brand: instrument cyan
  primary: '#00C8FF',
  primaryDim: '#007AA8',
  primaryFaint: '#0E2A38',

  // Semantic
  success: '#3FB950',
  warning: '#E3B341',
  danger: '#F85149',
  info: '#58A6FF',

  // Status indicators
  online: '#3FB950',
  offline: '#6B7785',
  anomaly: '#F85149',
} as const;

export type ColorToken = keyof typeof colors;
