import type { InvitationPreview } from '@mundfuld/shared';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Alert, Body, Button, EmptyState, Header, Loading, Screen, T } from '@/components/ui';
import { da } from '@/i18n/da';
import { invitationTokenFrom } from '@/lib/beta-ui';
import { haptic } from '@/lib/haptics';
import { DIARY_HREF } from '@/lib/routes';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';

const t = da.household;

type State =
  | { kind: 'loading' }
  | { kind: 'preview'; preview: InvitationPreview }
  | { kind: 'joined' }
  | { kind: 'declined' }
  | { kind: 'error'; message: string };

function close() {
  if (router.canGoBack()) router.back();
  else router.replace(DIARY_HREF);
}

/**
 * The household invitation (beta "household"): `mundfuld://husstand?t=<token>` or a link
 * pasted under Indstillinger → Husstand. Shows who invites ("Begge skal acceptere") and joins
 * only on "Ja, deltag"; the preview alone changes nothing. The token is sent in the request
 * body only. Reachable signed out too, so the screen can say "Log ind … og åbn linket igen".
 */
export default function HouseholdInvitationScreen() {
  const { api, user } = useSession();
  const params = useLocalSearchParams<{ t?: string }>();
  const token = invitationTokenFrom(params.t);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const signedIn = !!user && !user.needsConsent;

  useEffect(() => {
    if (!token || !signedIn) return;
    let alive = true;
    setState({ kind: 'loading' });
    api
      .previewInvitation(token)
      .then((preview) => {
        if (alive) setState({ kind: 'preview', preview });
      })
      .catch((err: unknown) => {
        if (alive) {
          setState({
            kind: 'error',
            message: err instanceof Error ? err.message : da.common.genericError,
          });
        }
      });
    return () => {
      alive = false;
    };
  }, [api, token, signedIn]);

  async function accept() {
    if (!token) return;
    setBusy(true);
    try {
      await api.acceptInvitation(token);
      haptic.success();
      setState({ kind: 'joined' });
    } catch (err) {
      setState({ kind: 'error', message: err instanceof Error ? err.message : da.common.genericError });
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (!token) {
    body = <EmptyState icon="link" text={t.noToken} />;
  } else if (!signedIn) {
    body = (
      <EmptyState
        icon="users"
        text={t.loginFirst}
        action={
          <Button
            label={t.toLogin}
            align="center"
            onPress={() => router.replace('/login' as Href)}
          />
        }
      />
    );
  } else if (state.kind === 'loading') {
    body = <Loading label={da.common.loading} />;
  } else if (state.kind === 'error') {
    body = <Alert>{state.message}</Alert>;
  } else if (state.kind === 'joined' || state.kind === 'declined') {
    body = (
      <EmptyState
        icon={state.kind === 'joined' ? 'checkCircle' : 'users'}
        text={state.kind === 'joined' ? t.joined : t.declined}
        action={
          <Button
            label={t.toDiary}
            align="center"
            onPress={() => router.replace(DIARY_HREF)}
            testID="to-diary"
          />
        }
      />
    );
  } else {
    const p = state.preview;
    body = (
      <View style={styles.preview}>
        <T variant="title3" testID="join-text">
          {t.joinText(p.inviterFirstName, p.memberCount)}
        </T>
        <Body muted>{t.joinWhat}</Body>
        <Button label={t.accept} icon="check" busy={busy} onPress={() => void accept()} />
        <Button
          label={t.decline}
          variant="quiet"
          align="center"
          disabled={busy}
          onPress={() => setState({ kind: 'declined' })}
        />
      </View>
    );
  }

  return (
    <>
      <Header title={t.joinTitle} />
      <Screen gap={SPACE.xl}>
        {body}
        {state.kind === 'error' || !token || !signedIn ? (
          <Button label={da.common.close} variant="quiet" align="center" onPress={close} />
        ) : null}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  preview: { gap: SPACE.l },
});
