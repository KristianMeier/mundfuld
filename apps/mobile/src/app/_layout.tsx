import '@/lib/zod-setup';
// One file per weight (the package index would bundle all 14 styles).
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Figtree_800ExtraBold } from '@expo-google-fonts/figtree/800ExtraBold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { createAuthService } from '@/lib/auth';
import { authClient } from '@/lib/auth-client';
import { API_URL } from '@/lib/config';
import { SessionProvider, useSession } from '@/lib/session';
import { FONT_FILES } from '@/theme/type';
import { ThemeProvider, useTheme } from '@/theme/use-theme';

void SplashScreen.preventAutoHideAsync();

const authService = createAuthService(authClient, API_URL);

/** Figtree 400–800 under the names src/theme/type.ts uses (bundled TTFs, no network). */
const FONTS = {
  [FONT_FILES[400]]: Figtree_400Regular,
  [FONT_FILES[500]]: Figtree_500Medium,
  [FONT_FILES[600]]: Figtree_600SemiBold,
  [FONT_FILES[700]]: Figtree_700Bold,
  [FONT_FILES[800]]: Figtree_800ExtraBold,
};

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
  const [fontsLoaded, fontError] = useFonts(FONTS);
  // A font that fails to load falls back to the system font rather than blocking the app.
  const ready = user !== undefined && (fontsLoaded || !!fontError);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  // Keep the splash screen until the fonts are in and we know whether a stored session is valid.
  if (!ready) return null;

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface } }}
      >
        <Stack.Protected guard={!!user && !user.needsConsent}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="log" />
          <Stack.Screen name="search" />
          <Stack.Screen name="goals" />
          <Stack.Screen name="barcode" />
        </Stack.Protected>
        {/* Google/Apple users accept consent and 18+ before anything else (SPEC.md 11). */}
        <Stack.Protected guard={!!user && user.needsConsent}>
          <Stack.Screen name="consent" />
        </Stack.Protected>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" />
          <Stack.Screen name="signup" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
