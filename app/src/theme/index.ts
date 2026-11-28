/**
 * Black and red. The app is always dark, so photos and the red accent carry it.
 * Anton for headlines, Barlow for everything else.
 */
const colors = {
  background: '#0A0A0B',
  card: '#151517',
  text: '#FFFFFF',
  muted: '#A8A8B0',
  border: '#2A2A2F',
  primary: '#FF1F3D',
  primarySoft: '#33101A',
  onPrimary: '#FFFFFF',
  accent: '#8E0E20',
  ink: '#1C1C20',
  onInk: '#FFFFFF',
  onInkMuted: '#C9C9CF',
  track: '#2A2A2F',
  warning: '#FF8A98',
  danger: '#FF5C70',
};

export type Colors = typeof colors;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
export const radius = { md: 8, lg: 16, button: 8, pill: 999 };

export const font = {
  regular: 'Barlow_400Regular',
  semibold: 'Barlow_600SemiBold',
  bold: 'Barlow_700Bold',
  heavy: 'Anton_400Regular',
};

export const photos = {
  lifter: require('../../assets/photos/lifter.jpg'),
  kickboxer: require('../../assets/photos/kickboxer.jpg'),
  athletes: require('../../assets/photos/athletes.jpg'),
  track: require('../../assets/photos/track.jpg'),
  runners: require('../../assets/photos/runners.jpg'),
};

export const useColors = (): Colors => colors;
