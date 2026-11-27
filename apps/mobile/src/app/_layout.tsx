import '@/lib/zod-setup';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { createAuthService } from '@/lib/auth';
import { authClient } from '@/lib/auth-client';
import { API_URL } from '@/lib/config';
import { SessionProvider, useSession } from '@/lib/session';
import { ThemeProvider, useTheme } from '@/theme/use-theme';

void SplashScreen.preventAutoHideAsync();

const authService = createAuthService(authClient);

export default function RootLayout() {
  return (
    <ThemeProvider>
      <SessionProvider auth={authService} baseUrl={API_URL}>
        <RootNavigator />
      </SessionProvider>
    </ThemeProvider>
  );
}

function RootNavigator() {
  const { user } = useSession();
  const { colors, scheme } = useTheme();

  useEffect(() => {
    if (user !== undefined) void SplashScreen.hideAsync();
  }, [user]);

  // Keep the splash screen until we know whether a stored session is still valid.
  if (user === undefined) return null;

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface } }}
      >
        <Stack.Protected guard={!!user}>
          <Stack.Screen name="index" />
          <Stack.Screen name="log" />
          <Stack.Screen name="search" />
          <Stack.Screen name="goals" />
          <Stack.Screen name="barcode" />
          <Stack.Screen name="history" />
          <Stack.Screen name="settings" />
        </Stack.Protected>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" />
          <Stack.Screen name="signup" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
