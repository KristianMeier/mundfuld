import { type Profile, exportFileName, hasBetaFeature } from '@mundfuld/shared';
import Constants from 'expo-constants';
import { type Href, Stack, router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert as RNAlert, Switch } from 'react-native';
import { sf } from '@/components/icon';
import { ThemeMenuRow } from '@/components/theme-menu';
import { Alert, Header, ListGroup, ListRow, Screen } from '@/components/ui';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { shareExportFile } from '@/lib/export-data';
import { enabledExtraFeatures, switchableExtraFeatures } from '@/lib/extra-features';
import { formatDa, localDateString } from '@/lib/format';
import { confirmEndDemo } from '@/lib/demo';
import { haptic } from '@/lib/haptics';
import { hasLogAccessory, openLogForDiaryDay } from '@/lib/log-button';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';
import { useTheme, useThemePreference } from '@/theme/use-theme';

const t = da.settings;
const version = Constants.expoConfig?.version ?? null;
/** A profile row before onboarding: no targets, defaults for the settings. */
const EMPTY_PROFILE: Profile = {
  kcalTarget: null,
  proteinGTarget: null,
  autoSendTranscript: false,
  betaFeatures: [],
};

function message(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message === t.shareUnavailable) return err.message;
  return da.common.genericError;
}

function openInBrowser(url: string) {
  void WebBrowser.openBrowserAsync(url);
}

/**
 * Settings and data (SPEC.md F11, DESIGN-APP.md "Indstillinger") as a native inset-grouped
 * list: Mål · Logning (Send automatisk) · Udseende (Tema menu) · Ekstra funktioner (one row
 * that pushes its own screen) · Dine data (Eksportér, Slet konto in red) · Om (Privatliv,
 * Kilder og licenser, version) · Log ud. A switch is its own feedback – no "Gemt" message.
 * Deleting the account and ending a demo ask with a native destructive alert.
 */
export default function SettingsScreen() {
  const { api, signOut, user } = useSession();
  const { colors } = useTheme();
  const { preference, setPreference } = useThemePreference();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [savingAutoSend, setSavingAutoSend] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Reload when coming back from Mål / Ekstra funktioner so the summaries are current.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      // A failed load from an earlier visit must not linger once this one succeeds.
      setError(null);
      void (async () => {
        try {
          const res = await api.getProfile();
          if (alive) setProfile(res);
        } catch (err) {
          if (alive) setError(message(err));
        }
      })();
      return () => {
        alive = false;
      };
    }, [api]),
  );

  const goalsParts = [
    profile?.kcalTarget != null ? t.goalsKcal(formatDa(profile.kcalTarget, 0)) : null,
    profile?.proteinGTarget != null ? t.goalsProtein(formatDa(profile.proteinGTarget, 0)) : null,
  ].filter((x): x is string => x !== null);
  const goalsSummary = goalsParts.length ? goalsParts.join(' · ') : t.goalsNone;
  const isDemo = user?.isDemo === true;
  const autoSend = profile?.autoSendTranscript ?? false;
  const extraOn = enabledExtraFeatures(profile);

  async function toggleAutoSend(value: boolean) {
    const before = profile;
    setProfile({ ...EMPTY_PROFILE, ...profile, autoSendTranscript: value });
    setSavingAutoSend(true);
    setError(null);
    setStatus('');
    try {
      const res = await api.patchProfile({ autoSendTranscript: value });
      setProfile(res.profile);
    } catch (err) {
      setProfile(before); // the switch springs back
      setError(message(err));
    } finally {
      setSavingAutoSend(false);
    }
  }

  async function exportData() {
    setExporting(true);
    setError(null);
    setStatus('');
    try {
      const date = localDateString();
      const json = await api.exportData(date);
      await shareExportFile(json, exportFileName(date));
      setStatus(t.exported);
    } catch (err) {
      setError(message(err));
    } finally {
      setExporting(false);
    }
  }

  /** "Slet konto": a native destructive alert; the API's { confirm: 'SLET' } is sent for you. */
  function confirmDelete() {
    haptic.warning();
    RNAlert.alert(t.deleteDialogTitle, t.deleteDialogText, [
      { text: t.deleteCancel, style: 'cancel' },
      { text: t.deleteConfirm, style: 'destructive', onPress: () => void deleteAccount() },
    ]);
  }

  async function deleteAccount() {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    setStatus('');
    try {
      await api.deleteAccount();
    } catch (err) {
      setError(message(err));
      setDeleting(false);
      return;
    }
    // The server has deleted everything; forget the session on the phone (the theme stays).
    RNAlert.alert(t.deleted);
    await signOut();
  }

  /**
   * A demo user's "Log ud" ends the demo the same way as the diary's row (confirmEndDemo):
   * ask, delete, sign out, land on login. A failed delete is shown and nothing is signed out.
   */
  async function logout() {
    if (!user?.isDemo) {
      void signOut();
      return;
    }
    if (deleting) return;
    setError(null);
    setStatus('');
    try {
      await confirmEndDemo({ api, signOut, onConfirmed: () => setDeleting(true) }, 'login');
    } catch (err) {
      setError(message(err));
      setDeleting(false);
    }
  }

  return (
    <>
      <Header title={t.title} large />
      {/* Below iOS 26 the tab bar has no "Log mad" accessory. */}
      {hasLogAccessory() ? null : (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon={sf('mic')}
            accessibilityLabel={da.tabs.log}
            variant="prominent"
            tintColor={colors.accent}
            onPress={openLogForDiaryDay}
          />
        </Stack.Toolbar>
      )}
      <Screen gap={SPACE.xxxl}>
        {status ? (
          <Alert tone="success" testID="status">
            {status}
          </Alert>
        ) : null}
        {error ? <Alert>{error}</Alert> : null}

        <ListGroup title={t.goalsTitle}>
          <ListRow
            icon="target"
            label={t.goalsRow}
            sublabel={goalsSummary}
            // VoiceOver reads what is shown (row + summary), not a shorter replacement.
            accessibilityLabel={`${t.goalsRow}, ${goalsSummary}`}
            onPress={() => router.push('/settings/goals' as Href)}
          />
        </ListGroup>

        <ListGroup title={t.voiceTitle} footer={t.autoSendHint}>
          <ListRow
            icon="mic"
            label={t.autoSend}
            right={
              <Switch
                accessibilityLabel={t.autoSend}
                accessibilityHint={t.autoSendHint}
                accessibilityRole="switch"
                accessibilityState={{
                  checked: autoSend,
                  disabled: savingAutoSend || profile === null,
                }}
                value={autoSend}
                disabled={savingAutoSend || profile === null}
                onValueChange={(v) => void toggleAutoSend(v)}
                trackColor={{ true: colors.accent, false: colors.surfaceSunken }}
                testID="auto-send"
              />
            }
          />
        </ListGroup>

        <ListGroup title={t.themeTitle}>
          <ThemeMenuRow value={preference} onChange={setPreference} />
        </ListGroup>

        {switchableExtraFeatures().length > 0 || hasBetaFeature(profile, 'household') ? (
          <ListGroup>
            {switchableExtraFeatures().length > 0 ? (
              <ListRow
                icon="sparkles"
                label={t.betaRow}
                {...(profile ? { value: t.betaRowValue(extraOn) } : {})}
                accessibilityLabel={profile ? t.betaRowLabel(extraOn) : t.betaRow}
                onPress={() => router.push('/settings/features' as Href)}
                testID="extra-features-row"
              />
            ) : null}
            {hasBetaFeature(profile, 'household') ? (
              <ListRow
                icon="users"
                label={da.household.title}
                sublabel={da.beta.features.household.title}
                accessibilityLabel={`${da.household.title}, ${da.beta.features.household.title}`}
                onPress={() => router.push('/settings/household' as Href)}
                testID="household-row"
              />
            ) : null}
          </ListGroup>
        ) : null}

        {/* A demo has no account to delete: "Log ud" ends it (and deletes it). */}
        <ListGroup title={t.dataTitle} {...(isDemo ? {} : { footer: t.deleteHint })}>
          <ListRow
            icon="download"
            label={exporting ? t.exporting : t.export}
            sublabel={t.exportHint}
            accessibilityLabel={`${exporting ? t.exporting : t.export}, ${t.exportHint}`}
            disabled={exporting}
            onPress={() => void exportData()}
            chevron={false}
            right={exporting ? <ActivityIndicator /> : undefined}
          />
          {isDemo ? null : (
            <ListRow
              icon="trash"
              label={deleting ? t.deleting : t.deleteAccount}
              destructive
              disabled={deleting}
              onPress={confirmDelete}
              right={deleting ? <ActivityIndicator /> : undefined}
              testID="delete-account"
            />
          )}
        </ListGroup>

        <ListGroup title={t.aboutTitle} footer={t.disclaimer}>
          <ListRow
            icon="shield"
            label={t.privacy}
            accessibilityRole="link"
            external
            onPress={() => openInBrowser(t.privacyUrl)}
          />
          <ListRow
            icon="books"
            label={t.sourcesTitle}
            onPress={() => router.push('/settings/sources' as Href)}
          />
          {version ? <ListRow icon="info" label={t.versionRow} value={version} /> : null}
        </ListGroup>

        <ListGroup>
          <ListRow
            label={isDemo && deleting ? da.diaryExtra.demo.ending : t.logout}
            tinted
            disabled={deleting}
            onPress={() => void logout()}
            right={isDemo && deleting ? <ActivityIndicator /> : undefined}
            testID="logout"
          />
        </ListGroup>
      </Screen>
    </>
  );
}
