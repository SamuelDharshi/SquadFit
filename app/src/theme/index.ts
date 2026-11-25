import { useColorScheme } from 'react-native';

const light = {
  background: '#F5F7F6',
  card: '#FFFFFF',
  text: '#12201B',
  muted: '#5E6F68',
  border: '#DDE5E1',
  primary: '#0B7A55',
  onPrimary: '#FFFFFF',
  track: '#E4ECE8',
  warning: '#9A6200',
  danger: '#B3261E',
};

const dark: typeof light = {
  background: '#0C1311',
  card: '#151F1B',
  text: '#EAF2EE',
  muted: '#9AACA4',
  border: '#26332E',
  primary: '#3ED9A0',
  onPrimary: '#06241A',
  track: '#24312C',
  warning: '#FFC261',
  danger: '#FF8A80',
};

export type Colors = typeof light;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
export const radius = { md: 12, lg: 20, pill: 999 };

export const useColors = (): Colors => (useColorScheme() === 'dark' ? dark : light);
