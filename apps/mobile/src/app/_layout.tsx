import '@/lib/zod-setup';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import type { ErrorBoundaryProps } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { da } from '@/i18n/da';
import { createAuthService } from '@/lib/auth';
import { authClient } from '@/lib/auth-client';
import { API_URL } from '@/lib/config';
import { headerOptions } from '@/lib/nav';
import { SessionProvider, useSession } from '@/lib/session';
import { createWidgetSync } from '@/lib/widget-sync';
import { todayWidgetSink } from '@/widgets/sink';
import { ThemeProvider, useTheme } from '@/theme/use-theme';

void SplashScreen.preventAutoHideAsync();

const authService = createAuthService(authClient, API_URL);
// Home Screen / Lock Screen widget: today's totals after every diary load/save, cleared on logout.
const widgetSync = createWidgetSync(todayWidgetSink);

/**
 * Shown instead of a crash when a screen throws while rendering: the message helps us find the
 * bug, and "Prøv igen" re-renders. (Expo Router's per-route error boundary.)
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <ScrollView contentContainerStyle={styles.error}>
      <Text style={styles.errorTitle}>{da.common.genericError}</Text>
      <Text selectable style={styles.errorText}>
        {String(error?.message ?? error)}
      </Text>
      <Text accessibilityRole="button" style={styles.errorRetry} onPress={() => void retry()}>
        {da.common.retry}
      </Text>
    </ScrollView>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.flex}>
      <ThemeProvider>
        <SessionProvider auth={authService} baseUrl={API_URL} widget={widgetSync}>
          <RootNavigator />
        </SessionProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

/**
 * The root stack (DESIGN-APP.md "Modal flows"): the tabs, and every flow that is not a
 * top-level destination as a sheet – "Log mad" and its "Vælg vare" as page sheets with a
 * native header, editing an entry as a form sheet with detents, the barcode scanner as a
 * full-screen modal with the live camera.
 */
function RootNavigator() {
  const { user } = useSession();
  const { colors, scheme } = useTheme();
  const ready = user !== undefined;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  // Keep the splash screen until we know whether a stored session is valid.
  if (!ready) return null;

  const header = { ...headerOptions(colors), headerShown: true };
  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface } }}
      >
        <Stack.Protected guard={!!user && !user.needsConsent}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="log"
            options={{ ...header, presentation: 'modal', title: da.log.title }}
          />
          {/* Search sheets with their own stack (list → pushed food detail): pick/_layout, add/_layout. */}
          <Stack.Screen name="pick" options={{ presentation: 'modal' }} />
          <Stack.Screen name="add" options={{ presentation: 'modal' }} />
          <Stack.Screen
            name="goals"
            options={{ ...header, presentation: 'modal', title: da.goals.editTitle }}
          />
          <Stack.Screen
            name="entry"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: [0.6, 1],
              sheetGrabberVisible: true,
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
          <Stack.Screen
            name="barcode"
            options={{ ...header, presentation: 'fullScreenModal', title: da.barcode.title }}
          />
          {/* Beta "recipes": paste a recipe → review → saved meal. */}
          <Stack.Screen
            name="recipe"
            options={{ ...header, presentation: 'modal', title: da.recipes.title }}
          />
        </Stack.Protected>
        {/* Beta "household" invitation (mundfuld://husstand?t=…): also signed out, so it can
            say "Log ind … og åbn linket igen". */}
        <Stack.Screen
          name="husstand"
          options={{ ...header, presentation: 'modal', title: da.household.joinTitle }}
        />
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  error: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 16 },
  errorTitle: { fontSize: 22, fontWeight: '700' },
  errorText: { fontSize: 15, opacity: 0.7 },
  errorRetry: { fontSize: 17, color: '#1f7363', paddingVertical: 12 },
});
