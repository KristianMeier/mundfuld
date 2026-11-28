import {
  type BetaFeature,
  DELETE_ACCOUNT_CONFIRMATION,
  type Profile,
  exportFileName,
  hasBetaFeature,
  withBetaFeature,
} from '@mundfuld/shared';
import Constants from 'expo-constants';
import { type Href, router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert as RNAlert, StyleSheet, Switch, View } from 'react-native';
import type { IconName } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import {
  Alert,
  Button,
  Header,
  ListGroup,
  ListRow,
  type Option,
  Screen,
  Segmented,
  T,
  TextField,
} from '@/components/ui';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { shareExportFile } from '@/lib/export-data';
import { formatDa, localDateString } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';
import { type ThemePreference, useTheme, useThemePreference } from '@/theme/use-theme';

const t = da.settings;
const THEMES: Option<ThemePreference>[] = [
  { value: 'system', label: da.theme.system },
  { value: 'light', label: da.theme.light },
  { value: 'dark', label: da.theme.dark },
];
const version = Constants.expoConfig?.version ?? null;
/** Beta features the app has UI for (the others are web-only for now, so no switch here). */
const APP_BETA_FEATURES = [
  'garmin',
  'whatsMissing',
  'recipes',
  'dietGuidelines',
  'household',
  'sources',
  'refine',
  'multiMeal',
  'offline',
  'canteen',
] as const satisfies readonly BetaFeature[];
const BETA_ICONS: Record<(typeof APP_BETA_FEATURES)[number], IconName> = {
  garmin: 'activity',
  whatsMissing: 'target',
  recipes: 'recipe',
  dietGuidelines: 'leaf',
  household: 'users',
  sources: 'info',
  refine: 'pencil',
  multiMeal: 'calendar',
  offline: 'wifiOff',
  canteen: 'utensils',
};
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
 * list: Mål · Logning (Send automatisk) · Udseende · Beta-features · Dine data (Eksportér,
 * Slet konto in red) · Om (Privatliv, Kilder og licenser, version) · Log ud. Mål and Kilder
 * are pushed in the Settings stack; the privacy page opens in the in-app browser.
 */
export default function SettingsScreen() {
  const { api, signOut } = useSession();
  const { colors } = useTheme();
  const { preference, setPreference } = useThemePreference();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [savingAutoSend, setSavingAutoSend] = useState(false);
  const [savingBeta, setSavingBeta] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const canDelete = confirmText.trim() === DELETE_ACCOUNT_CONFIRMATION;

  // Reload when coming back from Mål so the summary is current.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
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
  const autoSend = profile?.autoSendTranscript ?? false;

  async function toggleAutoSend(value: boolean) {
    const before = profile;
    setProfile({ ...EMPTY_PROFILE, ...profile, autoSendTranscript: value });
    setSavingAutoSend(true);
    setError(null);
    try {
      const res = await api.patchProfile({ autoSendTranscript: value });
      setProfile(res.profile);
      setStatus(t.saved);
    } catch (err) {
      setProfile(before); // the switch springs back
      setError(message(err));
    } finally {
      setSavingAutoSend(false);
    }
  }

  /** One switch per beta feature; the server stores the whole list (PATCH { betaFeatures }). */
  async function toggleBeta(feature: BetaFeature, value: boolean) {
    const before = profile;
    const betaFeatures = withBetaFeature(profile?.betaFeatures ?? [], feature, value);
    setProfile({ ...EMPTY_PROFILE, ...profile, betaFeatures });
    setSavingBeta(true);
    setError(null);
    try {
      const res = await api.patchProfile({ betaFeatures });
      setProfile(res.profile);
      setStatus(da.beta.saved);
    } catch (err) {
      setProfile(before); // the switch springs back
      setError(message(err));
    } finally {
      setSavingBeta(false);
    }
  }

  async function exportData() {
    setExporting(true);
    setError(null);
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

  function openDelete() {
    haptic.warning();
    setConfirmText('');
    setDeleteError(null);
    setDeleteOpen(true);
  }

  async function deleteAccount() {
    if (!canDelete || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteAccount();
    } catch (err) {
      setDeleteError(message(err));
      setDeleting(false);
      return;
    }
    // The server has deleted everything; forget the session on the phone (the theme stays).
    setDeleteOpen(false);
    RNAlert.alert(t.deleted);
    await signOut();
  }

  const switchColors = {
    trackColor: { true: colors.accent, false: colors.surfaceSunken },
  };

  return (
    <>
      <Header title={t.title} large />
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
            sublabel={goalsParts.length ? goalsParts.join(' · ') : t.goalsNone}
            accessibilityLabel={t.goalsEdit}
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
                {...switchColors}
                testID="auto-send"
              />
            }
          />
        </ListGroup>

        <ListGroup title={t.themeTitle}>
          <View style={styles.segmentRow}>
            <Segmented
              options={THEMES}
              value={preference}
              onChange={setPreference}
              label={da.theme.label}
            />
          </View>
        </ListGroup>

        <ListGroup title={da.beta.title} footer={da.beta.hint}>
          {APP_BETA_FEATURES.map((f) => (
            <ListRow
              key={f}
              icon={BETA_ICONS[f]}
              label={da.beta.features[f].title}
              sublabel={da.beta.features[f].description}
              right={
                <Switch
                  accessibilityLabel={da.beta.features[f].title}
                  accessibilityHint={da.beta.features[f].description}
                  accessibilityRole="switch"
                  accessibilityState={{
                    checked: hasBetaFeature(profile, f),
                    disabled: savingBeta || profile === null,
                  }}
                  value={hasBetaFeature(profile, f)}
                  disabled={savingBeta || profile === null}
                  onValueChange={(v) => void toggleBeta(f, v)}
                  {...switchColors}
                  testID={`beta-${f}`}
                />
              }
            />
          ))}
        </ListGroup>

        {hasBetaFeature(profile, 'household') ? (
          <ListGroup title={da.household.title}>
            <ListRow
              icon="users"
              label={da.household.title}
              sublabel={da.beta.features.household.title}
              onPress={() => router.push('/settings/household' as Href)}
              testID="household-row"
            />
          </ListGroup>
        ) : null}

        <ListGroup title={t.dataTitle} footer={t.deleteHint}>
          <ListRow
            icon="download"
            label={exporting ? t.exporting : t.export}
            sublabel={t.exportHint}
            disabled={exporting}
            onPress={() => void exportData()}
            chevron={false}
            right={exporting ? <ActivityIndicator /> : undefined}
          />
          <ListRow icon="trash" label={t.deleteAccount} destructive onPress={openDelete} />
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
          <ListRow label={t.logout} tinted onPress={() => void signOut()} />
        </ListGroup>
      </Screen>

      <Sheet
        visible={deleteOpen}
        title={t.deleteDialogTitle}
        onClose={() => {
          if (!deleting) setDeleteOpen(false);
        }}
      >
        <T variant="small">{t.deleteDialogText}</T>
        {deleteError ? <Alert>{deleteError}</Alert> : null}
        <TextField
          label={t.deleteTypeLabel}
          value={confirmText}
          onChangeText={setConfirmText}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
        />
        <Button
          label={deleting ? t.deleting : t.deleteConfirm}
          icon="trash"
          variant="danger"
          disabled={!canDelete}
          busy={deleting}
          onPress={() => void deleteAccount()}
        />
        <Button
          label={t.deleteCancel}
          variant="quiet"
          align="center"
          disabled={deleting}
          onPress={() => setDeleteOpen(false)}
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  segmentRow: { padding: SPACE.m },
});
