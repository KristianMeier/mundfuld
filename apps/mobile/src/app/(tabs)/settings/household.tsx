import {
  type CreatedInvitation,
  HOUSEHOLD_MAX_MEMBERS,
  type HouseholdResponse,
} from '@mundfuld/shared';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert as RNAlert, Share, StyleSheet, View } from 'react-native';
import {
  Alert,
  Button,
  Header,
  ListGroup,
  ListRow,
  Loading,
  Screen,
  T,
  TextField,
} from '@/components/ui';
import { da } from '@/i18n/da';
import { expiryDay, invitationLink, invitationTokenFrom } from '@/lib/beta-ui';
import { haptic } from '@/lib/haptics';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';

const t = da.household;

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : da.common.genericError;
}

/**
 * Indstillinger → "Husstand" (beta "household", TODO 8.6): who is in the household (first
 * names only), make a single-use invitation link and send it with the system share sheet,
 * withdraw unused links, leave (confirmed with a native alert). A link received elsewhere can
 * be pasted here; it opens the invitation screen (/husstand?t=…), which asks before joining.
 */
export default function HouseholdScreen() {
  const { api } = useSession();
  const [data, setData] = useState<HouseholdResponse | null>(null);
  const [created, setCreated] = useState<CreatedInvitation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [pasted, setPasted] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.getHousehold());
    } catch (err) {
      setError(messageOf(err));
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setStatus('');
    try {
      await action();
      await load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function shareLink(c: CreatedInvitation) {
    const url = invitationLink(c.token);
    try {
      await Share.share({ message: `${t.shareText} ${url}`, url });
    } catch {
      // Cancelled or no share target: the link stays on screen.
    }
  }

  function invite() {
    return run(async () => {
      const c = await api.createInvitation();
      setCreated(c);
      haptic.success();
      await shareLink(c);
    });
  }

  function revoke(id: string) {
    return run(async () => {
      await api.revokeInvitation(id);
      if (created?.id === id) setCreated(null);
      setStatus(t.revoked);
    });
  }

  function leave() {
    haptic.warning();
    RNAlert.alert(t.leave, t.leaveConfirm, [
      { text: da.common.cancel, style: 'cancel' },
      {
        text: t.leave,
        style: 'destructive',
        onPress: () =>
          void run(async () => {
            await api.leaveHousehold();
            setCreated(null);
            setStatus(t.left);
          }),
      },
    ]);
  }

  function openPasted() {
    const token = invitationTokenFrom(pasted);
    if (!token) return setPasteError(t.pasteInvalid);
    setPasteError(null);
    setPasted('');
    router.push({ pathname: '/husstand', params: { t: token } });
  }

  const members = data?.household?.members ?? [];
  const others = members.filter((m) => !m.isMe);
  const full = members.length >= HOUSEHOLD_MAX_MEMBERS;

  return (
    <>
      <Header title={t.title} />
      <Screen gap={SPACE.xxxl}>
        <T variant="small" tone="muted" style={styles.inset}>
          {t.intro}
        </T>
        {status ? (
          <Alert tone="success" testID="status">
            {status}
          </Alert>
        ) : null}
        {error ? <Alert>{error}</Alert> : null}

        {data === null && !error ? <Loading label={t.loading} /> : null}

        {data ? (
          <ListGroup
            title={t.members}
            footer={members.length === 0 ? t.none : others.length === 0 ? t.alone : t.shown}
          >
            {members.length ? (
              members.map((m) => (
                <ListRow
                  key={m.id}
                  icon="user"
                  label={m.isMe ? t.me(m.firstName) : m.firstName}
                  testID="household-member"
                />
              ))
            ) : (
              <ListRow icon="users" label={t.title} sublabel={t.none} />
            )}
          </ListGroup>
        ) : null}

        {data && !full ? (
          <ListGroup
            title={t.linkLabel}
            footer={created ? t.linkHint(expiryDay(created.expiresAt)) : undefined}
          >
            {created ? (
              <ListRow
                icon="link"
                label={invitationLink(created.token)}
                testID="invitation-link"
                right={
                  <Button
                    label={t.share}
                    icon="share"
                    variant="quiet"
                    onPress={() => void shareLink(created)}
                  />
                }
              />
            ) : null}
            <ListRow
              label={busy ? t.inviting : t.invite}
              tinted
              disabled={busy}
              onPress={() => void invite()}
              testID="invite"
            />
          </ListGroup>
        ) : null}

        {data && data.invitations.length ? (
          <ListGroup title={t.openLinks(data.invitations.length)}>
            {data.invitations.map((inv) => (
              <ListRow
                key={inv.id}
                icon="link"
                label={t.linkExpires(expiryDay(inv.expiresAt))}
                right={
                  <Button
                    label={t.revoke}
                    variant="quiet"
                    accessibilityLabel={t.revokeLabel(expiryDay(inv.expiresAt))}
                    disabled={busy}
                    onPress={() => void revoke(inv.id)}
                  />
                }
              />
            ))}
          </ListGroup>
        ) : null}

        {data && !data.household ? (
          <ListGroup title={t.pasteTitle}>
            <View style={styles.block}>
              <TextField
                label={t.pasteLabel}
                placeholder={t.pastePlaceholder}
                value={pasted}
                onChangeText={setPasted}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                returnKeyType="go"
                onSubmitEditing={openPasted}
                error={pasteError}
              />
              <Button label={t.pasteOpen} variant="secondary" onPress={openPasted} />
            </View>
          </ListGroup>
        ) : null}

        {data?.household ? (
          <ListGroup>
            <ListRow
              icon="logOut"
              label={t.leave}
              destructive
              disabled={busy}
              onPress={leave}
              testID="leave"
            />
          </ListGroup>
        ) : null}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: SPACE.l },
  block: { padding: SPACE.l, gap: SPACE.m },
});
