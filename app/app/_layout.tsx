import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState, useColorScheme } from 'react-native';

import { registerBackgroundSync } from '@/lib/background';
import { syncActivity } from '@/lib/health';
import { useNotificationRoute } from '@/lib/notification-route';
import { SessionProvider, useSession } from '@/lib/session';
import { ConversationProvider } from '@/lib/voice';
import { useColors } from '@/theme';

SplashScreen.preventAutoHideAsync();

function Navigator() {
  const { loading, session, profile } = useSession();
  const ready = !!session && !!profile;
  useNotificationRoute(ready);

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
    <Stack>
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
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const c = useColors();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      background: c.background,
      card: c.card,
      text: c.text,
      border: c.border,
      primary: c.primary,
    },
  };
  return (
    <ThemeProvider value={theme}>
      <SessionProvider>
        <ConversationProvider>
          <Navigator />
        </ConversationProvider>
      </SessionProvider>
    </ThemeProvider>
  );
}
