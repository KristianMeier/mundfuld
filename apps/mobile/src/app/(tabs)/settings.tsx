import {
  type BetaFeature,
  DELETE_ACCOUNT_CONFIRMATION,
  type DataSourcesResponse,
  type IconName,
  type Profile,
  exportFileName,
  hasBetaFeature,
  withBetaFeature,
} from '@mundfuld/shared';
import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import Constants from 'expo-constants';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Alert as RNAlert,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import {
  Alert,
  Button,
  Card,
  Header,
  IconWell,
  ListGroup,
  ListRow,
  Logo,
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
import { useSession } from '@/lib/session';
import { RADIUS, SPACE } from '@/theme/tokens';
import { type ThemePreference, useTheme, useThemePreference } from '@/theme/use-theme';

const t = da.settings;
const THEMES: Option<ThemePreference>[] = [
  { value: 'system', label: da.theme.system, icon: 'monitor' },
  { value: 'light', label: da.theme.light, icon: 'sun' },
  { value: 'dark', label: da.theme.dark, icon: 'moon' },
];
const version = Constants.expoConfig?.version ?? null;
/** Beta features the app has UI for (the others are web-only for now, so no switch here). */
const APP_BETA_FEATURES = ['garmin'] as const satisfies readonly BetaFeature[];
const BETA_ICONS: Record<(typeof APP_BETA_FEATURES)[number], IconName> = { garmin: 'activity' };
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

function open(url: string) {
  void WebBrowser.openBrowserAsync(url);
}

/**
 * Settings and data (SPEC.md F11): targets, "Send automatisk", theme (System/Lys/Mørk, kept on
 * the device), export (share sheet), delete account (type SLET – required in-app by Apple),
 * log out, sources and licences, disclaimer and the privacy page.
 */
export default function SettingsScreen() {
  const { api, signOut } = useSession();
  const { colors } = useTheme();
  const { preference, setPreference } = useThemePreference();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [sources, setSources] = useState<DataSourcesResponse['sources']>([]);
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

  // Reload when coming back from /goals so the summary is current.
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
      // Sources are a nice-to-have: the licence texts are shown even if this fails.
      void (async () => {
        try {
          const res = await api.getSources();
          if (alive) setSources(res.sources);
        } catch {
          // ignore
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

  return (
    <Screen inTabs gap={SPACE.xxl}>
      <Header title={t.title} />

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
          onPress={() => router.push('/goals')}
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
              value={autoSend}
              disabled={savingAutoSend || profile === null}
              onValueChange={(v) => void toggleAutoSend(v)}
              trackColor={{ true: colors.accent, false: colors.surfaceSunken }}
              thumbColor={Platform.OS === 'android' ? colors.surfaceRaised : undefined}
              ios_backgroundColor={colors.surfaceSunken}
              testID="auto-send"
            />
          }
        />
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
                value={hasBetaFeature(profile, f)}
                disabled={savingBeta || profile === null}
                onValueChange={(v) => void toggleBeta(f, v)}
                trackColor={{ true: colors.accent, false: colors.surfaceSunken }}
                thumbColor={Platform.OS === 'android' ? colors.surfaceRaised : undefined}
                ios_backgroundColor={colors.surfaceSunken}
                testID={`beta-${f}`}
              />
            }
          />
        ))}
      </ListGroup>

      <View style={styles.group}>
        <T variant="smallStrong" tone="muted" accessibilityRole="header" style={styles.groupTitle}>
          {t.themeTitle}
        </T>
        <Segmented
          options={THEMES}
          value={preference}
          onChange={setPreference}
          label={da.theme.label}
        />
      </View>

      <ListGroup title={t.dataTitle}>
        <ListRow
          icon="download"
          label={exporting ? t.exporting : t.export}
          sublabel={t.exportHint}
          disabled={exporting}
          onPress={() => void exportData()}
          right={exporting ? <ActivityIndicator color={colors.accent} /> : undefined}
        />
      </ListGroup>

      <ListGroup title={t.aboutTitle}>
        <ListRow
          icon="shield"
          label={t.privacy}
          accessibilityRole="link"
          external
          onPress={() => open(t.privacyUrl)}
        />
        <ListRow icon="info" label={t.disclaimerTitle} sublabel={t.disclaimerText} />
      </ListGroup>

      <View style={styles.group}>
        <T variant="smallStrong" tone="muted" accessibilityRole="header" style={styles.groupTitle}>
          {t.sourcesTitle}
        </T>
        <Card gap={SPACE.s}>
          <T variant="caption" testID="fcdb-attribution">
            {`${t.fcdbCitation} `}
            <T
              variant="caption"
              tone="accent"
              accessibilityRole="link"
              onPress={() => open(t.fcdbDoi)}
            >
              {t.fcdbDoi}
            </T>
            {` – ${t.licensedUnder} `}
            <T
              variant="caption"
              tone="accent"
              accessibilityRole="link"
              onPress={() => open(t.fcdbLicenseUrl)}
            >
              {t.fcdbLicense}
            </T>
            .
          </T>
          <T variant="caption" testID="off-attribution">
            <T
              variant="caption"
              tone="accent"
              accessibilityRole="link"
              onPress={() => open(t.offUrl)}
            >
              {t.offText}
            </T>
            {' ('}
            <T
              variant="caption"
              tone="accent"
              accessibilityRole="link"
              onPress={() => open(t.offLicenseUrl)}
            >
              {t.offLicense}
            </T>
            )
          </T>
          {sources.map((s) => (
            <T key={s.name} variant="caption" tone="muted">
              {t.datasetVersion(
                s.name === 'fcdb' ? 'FCDB' : s.name === 'off' ? 'Open Food Facts' : s.name,
                s.version,
              )}
            </T>
          ))}
        </Card>
      </View>

      <ListGroup title={t.accountTitle}>
        <ListRow icon="logOut" label={t.logout} onPress={() => void signOut()} />
        <ListRow
          icon="trash"
          label={t.deleteAccount}
          sublabel={t.deleteHint}
          destructive
          onPress={openDelete}
        />
      </ListGroup>

      <View style={styles.footer}>
        <Logo width={120} />
        {version ? (
          <T variant="caption" tone="muted">
            {t.version(version)}
          </T>
        ) : null}
      </View>

      <Modal
        visible={deleteOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setDeleteOpen(false);
        }}
      >
        <View style={styles.backdrop}>
          <View
            style={[styles.dialog, { backgroundColor: colors.surfaceRaised }]}
            accessibilityViewIsModal
          >
            <IconWell icon="trash" size={48} tone="danger" />
            <T variant="heading" accessibilityRole="header">
              {t.deleteDialogTitle}
            </T>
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
              variant="secondary"
              disabled={deleting}
              onPress={() => setDeleteOpen(false)}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACE.s },
  groupTitle: { paddingHorizontal: SPACE.xs },
  footer: { alignItems: 'center', gap: SPACE.xs, paddingTop: SPACE.s },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 14, 12, 0.5)',
    justifyContent: 'center',
    padding: SPACE.xl,
  },
  dialog: {
    borderRadius: RADIUS.card,
    padding: SPACE.xl,
    gap: SPACE.l,
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
  },
});
