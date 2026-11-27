import {
  DELETE_ACCOUNT_CONFIRMATION,
  type DataSourcesResponse,
  type Profile,
  exportFileName,
} from '@mundfuld/shared';
import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { Modal, Pressable, Alert as RNAlert, StyleSheet, Switch, Text, View } from 'react-native';
import { Alert, Body, Button, Card, Screen, TextField, Title } from '@/components/ui';
import { da } from '@/i18n/da';
import { ApiError } from '@/lib/api';
import { shareExportFile } from '@/lib/export-data';
import { formatDa, localDateString } from '@/lib/format';
import { useSession } from '@/lib/session';
import { RADIUS } from '@/theme/tokens';
import { type ThemePreference, useTheme, useThemePreference } from '@/theme/use-theme';

const t = da.settings;
const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: da.theme.system },
  { value: 'light', label: da.theme.light },
  { value: 'dark', label: da.theme.dark },
];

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
          if (alive) setProfile(res.profile);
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
    setProfile({ kcalTarget: null, proteinGTarget: null, ...profile, autoSendTranscript: value });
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
    <Screen>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.back.replace('← ', '')}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={styles.link}
        >
          <Text style={{ color: colors.accent, fontSize: 16 }}>{t.back}</Text>
        </Pressable>
        <Title>{t.title}</Title>
      </View>

      {status ? (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.inkMuted }} testID="status">
          {status}
        </Text>
      ) : null}
      {error ? <Alert>{error}</Alert> : null}

      <Card>
        <Heading>{t.goalsTitle}</Heading>
        <Body muted>{goalsParts.length ? goalsParts.join(' · ') : t.goalsNone}</Body>
        <Button label={t.goalsEdit} variant="secondary" onPress={() => router.push('/goals')} />
      </Card>

      <Card>
        <Heading>{t.voiceTitle}</Heading>
        <View style={styles.switchRow}>
          <Text style={[styles.bold, { color: colors.ink, flex: 1 }]}>{t.autoSend}</Text>
          <Switch
            accessibilityLabel={t.autoSend}
            accessibilityHint={t.autoSendHint}
            value={autoSend}
            disabled={savingAutoSend || profile === null}
            onValueChange={(v) => void toggleAutoSend(v)}
            trackColor={{ true: colors.accent, false: colors.line }}
            testID="auto-send"
          />
        </View>
        <Body muted>{t.autoSendHint}</Body>
      </Card>

      <Card>
        <Heading>{t.themeTitle}</Heading>
        <View
          style={styles.segments}
          accessibilityRole="radiogroup"
          accessibilityLabel={da.theme.label}
        >
          {THEMES.map((th) => {
            const selected = th.value === preference;
            return (
              <Pressable
                key={th.value}
                accessibilityRole="radio"
                accessibilityState={{ selected, checked: selected }}
                accessibilityLabel={th.label}
                onPress={() => setPreference(th.value)}
                style={[
                  styles.segment,
                  {
                    borderColor: selected ? colors.accent : colors.line,
                    backgroundColor: selected ? colors.accent : colors.surfaceRaised,
                  },
                ]}
              >
                <Text
                  style={{ color: selected ? colors.accentInk : colors.ink, fontWeight: '600' }}
                >
                  {th.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Card>
        <Heading>{t.dataTitle}</Heading>
        <Button
          label={exporting ? t.exporting : t.export}
          variant="secondary"
          busy={exporting}
          onPress={() => void exportData()}
        />
        <Body muted>{t.exportHint}</Body>
        <Button label={t.deleteAccount} variant="secondary" onPress={openDelete} />
        <Body muted>{t.deleteHint}</Body>
        <Button label={t.logout} variant="secondary" onPress={() => void signOut()} />
      </Card>

      <Card>
        <Heading>{t.sourcesTitle}</Heading>
        <Text style={{ color: colors.ink, fontSize: 14 }} testID="fcdb-attribution">
          {`${t.fcdbCitation} `}
          <Text
            accessibilityRole="link"
            style={{ color: colors.accent }}
            onPress={() => open(t.fcdbDoi)}
          >
            {t.fcdbDoi}
          </Text>
          {` – ${t.licensedUnder} `}
          <Text
            accessibilityRole="link"
            style={{ color: colors.accent }}
            onPress={() => open(t.fcdbLicenseUrl)}
          >
            {t.fcdbLicense}
          </Text>
          .
        </Text>
        <Text style={{ color: colors.ink, fontSize: 14 }} testID="off-attribution">
          <Text
            accessibilityRole="link"
            style={{ color: colors.accent }}
            onPress={() => open(t.offUrl)}
          >
            {t.offText}
          </Text>
          {' ('}
          <Text
            accessibilityRole="link"
            style={{ color: colors.accent }}
            onPress={() => open(t.offLicenseUrl)}
          >
            {t.offLicense}
          </Text>
          )
        </Text>
        {sources.map((s) => (
          <Text key={s.name} style={{ color: colors.inkMuted, fontSize: 14 }}>
            {t.datasetVersion(
              s.name === 'fcdb' ? 'FCDB' : s.name === 'off' ? 'Open Food Facts' : s.name,
              s.version,
            )}
          </Text>
        ))}
      </Card>

      <View style={styles.footer}>
        <Body muted>{t.disclaimer}</Body>
        <Pressable accessibilityRole="link" onPress={() => open(t.privacyUrl)} style={styles.link}>
          <Text style={{ color: colors.accent, fontSize: 16 }}>{t.privacy}</Text>
        </Pressable>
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
            <Title>{t.deleteDialogTitle}</Title>
            <Body>{t.deleteDialogText}</Body>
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

function Heading({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.h2, { color: colors.ink }]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4 },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  h2: { fontSize: 17, fontWeight: '700' },
  bold: { fontSize: 16, fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 12 },
  segments: { flexDirection: 'row', gap: 8 },
  segment: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { gap: 8, paddingBottom: 16 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 20,
  },
  dialog: {
    borderRadius: 16,
    padding: 20,
    gap: 16,
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
  },
});
