import {
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
} from '@expo-google-fonts/bricolage-grotesque';
import { JetBrainsMono_700Bold } from '@expo-google-fonts/jetbrains-mono';
import {
  SpaceGrotesk_400Regular,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
  useFonts,
} from '@expo-google-fonts/space-grotesk';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState, Platform, View } from 'react-native';

import { registerBackgroundSync } from '@/lib/background';
import { syncActivity } from '@/lib/health';
import { useNotificationRoute } from '@/lib/notification-route';
import { SessionProvider, useSession } from '@/lib/session';
import { ConversationProvider } from '@/lib/voice';
import { font, useColors } from '@/theme';

SplashScreen.preventAutoHideAsync();

function Navigator() {
  const { loading, session, profile } = useSession();
  const ready = !!session && !!profile;
  useNotificationRoute(ready);
  const c = useColors();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  // Sync steps when the app opens or returns to the foreground.
  useEffect(() => {
    if (!ready) return;
    const sync = () => syncActivity().catch(() => {});
    sync();
    registerBackgroundSync().catch(() => {});
    const sub = AppState.addEventListener('change', (s) => s === 'active' && sync());
    return () => sub.remove();
  }, [ready]);

  if (loading) return null;

  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: c.background },
        headerTintColor: c.text,
        headerTitleStyle: { fontFamily: font.heavy, fontSize: 20 },
      }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)/sign-in" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !profile}>
        <Stack.Screen name="(auth)/onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)/profile-setup" options={{ title: 'About you' }} />
      </Stack.Protected>
      <Stack.Protected guard={ready}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="squad/new" options={{ title: 'New squad' }} />
        <Stack.Screen name="squad/join" options={{ title: 'Join a squad' }} />
        <Stack.Screen name="squad/[id]" options={{ title: 'Squad' }} />
        <Stack.Screen name="import-plan" options={{ title: 'Import a plan' }} />
        <Stack.Screen name="exercise/[position]" options={{ title: 'Exercise' }} />
        <Stack.Screen name="coach" options={{ title: 'Coach' }} />
        <Stack.Screen name="results" options={{ title: 'Weekly results' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const c = useColors();
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    JetBrainsMono_700Bold,
    SpaceGrotesk_400Regular,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    GeistPixel: require('../assets/fonts/GeistPixel-Square.ttf'),
  });
  const theme = {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      background: c.background,
      card: c.card,
      text: c.text,
      border: c.border,
      primary: c.primary,
    },
  };
  // A font that fails to load falls back to the system font.
  if (!fontsLoaded && !fontError) return null;

  const app = (
    <ThemeProvider value={theme}>
      <SessionProvider>
        <ConversationProvider>
          <Navigator />
        </ConversationProvider>
      </SessionProvider>
    </ThemeProvider>
  );

  // On a desktop browser, keep the app at phone width.
  if (Platform.OS !== 'web') return app;
  return (
    <View style={{ flex: 1, alignItems: 'center', backgroundColor: '#0A0B0C' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 460, overflow: 'hidden' }}>{app}</View>
    </View>
  );
}
