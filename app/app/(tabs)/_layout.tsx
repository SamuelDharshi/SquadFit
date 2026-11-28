import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import { Platform } from 'react-native';

import { font, useColors } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Home', icon: 'home' },
  { name: 'today', title: 'Today', icon: 'flame' },
  { name: 'squads', title: 'Squads', icon: 'people' },
  { name: 'ranks', title: 'Ranks', icon: 'trophy' },
  { name: 'coach', title: 'Coach', icon: 'mic' },
  { name: 'profile', title: 'Profile', icon: 'person' },
];

export default function TabLayout() {
  const c = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: c.background },
        headerTintColor: c.text,
        headerTitleStyle: { fontFamily: font.heavy, fontSize: 24 },
        tabBarLabelStyle: { fontFamily: font.semibold, fontSize: 11 },
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        // The default height clips the labels in browsers.
        tabBarStyle: {
          backgroundColor: c.card,
          borderTopColor: c.border,
          ...(Platform.OS === 'web' ? { height: 64, paddingBottom: 8 } : null),
        },
      }}>
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            // Home draws its own dark header.
            headerShown: tab.name !== 'index',
            // Coach is opened from Home, so it needs no tab button.
            href: tab.name === 'coach' ? null : undefined,
            tabBarIcon: ({ color, size }) => (
              <Ionicons name={tab.icon} color={color as string} size={size} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
