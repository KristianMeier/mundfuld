import { IsoDate, Meal, type ParseResult, mealForTime } from '@mundfuld/shared';
import { Stack, router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { DIARY_HREF } from '@/lib/routes';
import { useCallback, useEffect, useRef, useState } from 'react';
import { sf } from '@/components/icon';
import { Alert, Button, EmptyState, Header, Loading, Screen } from '@/components/ui';
import { da } from '@/i18n/da';
import { useBetaFlags } from '@/lib/beta-flags';
import { localDateString, localTimeString } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { offlineQueue } from '@/lib/offline-queue';
import { placeStore } from '@/lib/place-store';
import { useSession } from '@/lib/session';
import { SPACE } from '@/theme/tokens';
import type { AiLogSource } from '@/lib/review';
import { LOG_MODES, type LogMode, ModeTabs } from '@/log/parts';
import { PhotoPanel } from '@/log/photo-panel';
import { ReviewView, confirmDiscard } from '@/log/review-view';
import { TextPanel } from '@/log/text-panel';
import { VoicePanel } from '@/log/voice-panel';

/** Back to the diary; also works when /log was opened directly (deep link, tests). */
function goToDiary() {
  if (router.canGoBack()) router.back();
  else router.replace(DIARY_HREF);
}

const MODE_FOR_SOURCE: Record<AiLogSource, LogMode> = {
  text: 'text',
  voice: 'voice',
  photo: 'photo',
  photo_voice: 'photoVoice',
};

type Review = {
  result: ParseResult;
  source: AiLogSource;
  /** Beta "canteen": the place the entries are saved with. */
  placeId: string | null;
  /** Beta "offline": the review came from the queue ("Tjek og gem"). */
  queued?: boolean;
};

/** "YYYY-MM-DDTHH:mm" → a Date in local time (for the meal of a queued log). */
function localDate(localTime: string): Date {
  const [d = '', t = '00:00'] = localTime.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [h, min] = t.split(':').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, day ?? 1, h ?? 0, min ?? 0);
}

/**
 * "Log mad" (SPEC.md F4/F5): the tabs Tal / Foto / Foto + tale / Skriv → the review screen
 * → POST /api/diary/entries with the aiRequestId and the matching logSource. Optional
 * `?dato=YYYY-MM-DD&maaltid=lunch` (same names as the web) pick the diary day and meal;
 * `?ko=<id>` (beta "offline") opens a log made without net that is ready to check and save.
 */
export default function LogScreen() {
  const params = useLocalSearchParams<{
    dato?: string;
    maaltid?: string;
    mode?: string;
    ko?: string;
  }>();
  const { user } = useSession();
  const beta = useBetaFlags();
  const [date, setDate] = useState(() =>
    IsoDate.safeParse(params.dato).success && params.dato ? params.dato : localDateString(),
  );
  const [meal, setMeal] = useState<Meal>(() => {
    const p = Meal.safeParse(params.maaltid);
    return p.success ? p.data : mealForTime(new Date());
  });
  // `?mode=voice|photo|photoVoice|text` (quick actions, deep links); otherwise Tal – voice is
  // the star (DESIGN-APP.md principle 5).
  const [mode, setMode] = useState<LogMode>(() =>
    LOG_MODES.includes(params.mode as LogMode) ? (params.mode as LogMode) : 'voice',
  );
  /** The photo tabs open the camera directly – but only after the user (or a link) chose them. */
  const [cameraNow, setCameraNow] = useState(
    params.mode === 'photo' || params.mode === 'photoVoice',
  );
  const [text, setText] = useState('');
  const [locked, setLocked] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [queued, setQueued] = useState(false);
  const [queueProblem, setQueueProblem] = useState<string | null>(params.ko ? '' : null);

  // Beta "offline": "Tjek og gem" from the diary opens the queued result.
  useEffect(() => {
    const id = params.ko;
    if (!id || !user) return;
    let alive = true;
    void offlineQueue()
      .get(id, user.id)
      .then((item) => {
        if (!alive) return;
        if (!item?.result) return setQueueProblem(da.offline.notFound);
        setQueueProblem(null);
        setDate(item.date);
        setMeal(item.meal ?? mealForTime(localDate(item.localTime)));
        setReview({
          result: item.result,
          source: item.kind === 'photo' ? 'photo' : 'text',
          placeId: null,
          queued: true,
        });
      });
    return () => {
      alive = false;
    };
  }, [params.ko, user]);

  const showResult = useCallback((result: ParseResult, source: AiLogSource) => {
    setLocked(false);
    const { canteenOn, placeId } = placeStore.get();
    const photo = source === 'photo' || source === 'photo_voice';
    setReview({ result, source, placeId: photo && canteenOn ? placeId : null });
  }, []);

  const retry = useCallback(() => {
    if (review?.queued) return goToDiary();
    if (review) setMode(MODE_FOR_SOURCE[review.source]);
    setCameraNow(false);
    setDirty(false);
    setReview(null);
  }, [review]);

  // Don't lose a review: while rows are left to save, swipe-down/back asks first (the one
  // "Kassér listen?" dialog, confirmDiscard). A list from the offline queue stays in the queue,
  // and an empty list (everything removed) has nothing to lose.
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const afterLeave = useRef<(() => void) | null>(null);
  const guard = review !== null && !review.queued && dirty && !leaving;
  usePreventRemove(guard, ({ repeat }) => confirmDiscard(() => leave(repeat)));
  /** Turns the guard off, then navigates once the screen has re-rendered without it. */
  function leave(go: () => void) {
    afterLeave.current = go;
    setLeaving(true);
  }
  useEffect(() => {
    if (!leaving || !afterLeave.current) return;
    const go = afterLeave.current;
    afterLeave.current = null;
    go();
  }, [leaving]);

  const offlineOn = beta.has('offline');
  /** Beta "offline": queue the log when the phone has no net. */
  async function queue(
    input: { kind: 'text'; text: string } | { kind: 'photo'; imageUri: string },
  ) {
    if (!offlineOn || !user) return false;
    try {
      await offlineQueue().enqueue({
        ...input,
        userId: user.id,
        date,
        meal,
        localTime: localTimeString(),
      });
    } catch {
      return false;
    }
    haptic.success();
    setLocked(false);
    setQueued(true);
    return true;
  }

  const closeButton = (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button accessibilityLabel={da.log.close} onPress={goToDiary}>
        <Stack.Toolbar.Label>{da.common.cancel}</Stack.Toolbar.Label>
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );

  if (review) {
    return (
      <ReviewView
        header={
          <>
            <Header title={da.review.title} />
            {/* Back to the input, like "Prøv igen" (the sheet itself closes with a swipe). */}
            <Stack.Toolbar placement="left">
              <Stack.Toolbar.Button
                icon={sf('chevronLeft')}
                accessibilityLabel={da.common.back}
                onPress={() => (guard ? confirmDiscard(retry) : retry())}
              />
            </Stack.Toolbar>
          </>
        }
        result={review.result}
        logSource={review.source}
        date={date}
        meal={meal}
        onMealChange={setMeal}
        onRetry={retry}
        onSaved={() => leave(goToDiary)}
        onClose={goToDiary}
        onDirtyChange={setDirty}
        placeId={review.placeId}
      />
    );
  }

  if (queueProblem !== null) {
    return (
      <>
        <Header title={da.log.title} />
        {closeButton}
        <Screen gap={SPACE.xl}>
          {queueProblem ? <Alert>{queueProblem}</Alert> : <Loading label={da.common.loading} />}
        </Screen>
      </>
    );
  }

  if (queued) {
    return (
      <>
        <Header title={da.log.title} />
        {closeButton}
        <Screen gap={SPACE.xl}>
          <EmptyState
            icon="clock"
            title={da.offline.queued}
            text={`${da.offline.offlineHint}\n${da.offline.hint}`}
            action={<Button label={da.common.close} icon="check" onPress={goToDiary} />}
          />
        </Screen>
      </>
    );
  }

  return (
    <>
      <Header title={da.log.title} />
      {closeButton}
      <Screen gap={SPACE.xxl}>
        <ModeTabs
          value={mode}
          onChange={(m) => {
            setLocked(false);
            setCameraNow(m === 'photo' || m === 'photoVoice');
            setMode(m);
          }}
          disabled={locked}
        />
        {mode === 'voice' ? (
          <VoicePanel
            meal={meal}
            onParsed={(r) => showResult(r, 'voice')}
            onWriteInstead={(t) => {
              if (t) setText(t);
              setLocked(false);
              setMode('text');
            }}
            onBusyChange={setLocked}
            offlineOn={offlineOn}
          />
        ) : mode === 'photo' || mode === 'photoVoice' ? (
          <PhotoPanel
            key={mode}
            withVoice={mode === 'photoVoice'}
            meal={meal}
            onParsed={showResult}
            onBusyChange={setLocked}
            canteen={beta.has('canteen')}
            autoCamera={cameraNow}
            {...(offlineOn
              ? { onOffline: (uri: string) => queue({ kind: 'photo', imageUri: uri }) }
              : {})}
          />
        ) : (
          <TextPanel
            text={text}
            onTextChange={setText}
            meal={meal}
            onParsed={(r) => showResult(r, 'text')}
            onBusyChange={setLocked}
            {...(offlineOn ? { onOffline: (t: string) => queue({ kind: 'text', text: t }) } : {})}
          />
        )}
      </Screen>
    </>
  );
}
