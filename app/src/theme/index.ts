/**
 * Visual language modelled on the Sandow fitness UI kit: orange accent, near-black
 * ink, soft grey canvas, large radii and Work Sans. Recreated in code; no kit assets.
 */
import { useColorScheme } from 'react-native';

const light = {
  background: '#F3F3F4',
  card: '#FFFFFF',
  text: '#111214',
  muted: '#676C75',
  border: '#E4E5E8',
  primary: '#F97316',
  primarySoft: '#FFEDD5',
  onPrimary: '#FFFFFF',
  accent: '#2563EB',
  ink: '#111214',
  onInk: '#FFFFFF',
  onInkMuted: '#BABBBE',
  track: '#E8E9EB',
  warning: '#C2410C',
  danger: '#E11D48',
};

const dark: typeof light = {
  background: '#111214',
  card: '#1E2024',
  text: '#FFFFFF',
  muted: '#9EA0A5',
  border: '#33363D',
  primary: '#F97316',
  primarySoft: '#3A2416',
  onPrimary: '#FFFFFF',
  accent: '#3B82F6',
  ink: '#24262B',
  onInk: '#FFFFFF',
  onInkMuted: '#BABBBE',
  track: '#33363D',
  warning: '#FDBA74',
  danger: '#FB7185',
};

export type Colors = typeof light;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
export const radius = { md: 16, lg: 28, button: 19, pill: 999 };

export const font = {
  regular: 'WorkSans_400Regular',
  semibold: 'WorkSans_600SemiBold',
  bold: 'WorkSans_700Bold',
  heavy: 'WorkSans_800ExtraBold',
};

export const useColors = (): Colors => (useColorScheme() === 'dark' ? dark : light);
