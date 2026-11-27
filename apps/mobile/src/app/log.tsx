import { IsoDate, Meal, type ParseResult, mealForTime } from '@mundfuld/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler } from 'react-native';
import { Button, Screen, Title } from '@/components/ui';
import { da } from '@/i18n/da';
import { localDateString } from '@/lib/format';
import type { AiLogSource } from '@/lib/review';
import { type LogMode, ModeTabs } from '@/log/parts';
import { PhotoPanel } from '@/log/photo-panel';
import { ReviewView } from '@/log/review-view';
import { TextPanel } from '@/log/text-panel';
import { VoicePanel } from '@/log/voice-panel';

/** Back to the diary; also works when /log was opened directly (deep link, tests). */
function goToDiary() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

const MODE_FOR_SOURCE: Record<AiLogSource, LogMode> = {
  text: 'text',
  voice: 'voice',
  photo: 'photo',
  photo_voice: 'photoVoice',
};

/**
 * "Log mad" (SPEC.md F4/F5): the tabs Tal / Billede / Billede + tale / Skriv → the review screen
 * → POST /api/diary/entries with the aiRequestId and the matching logSource. Optional
 * `?dato=YYYY-MM-DD&maaltid=lunch` (same names as the web) pick the diary day and meal.
 */
export default function LogScreen() {
  const params = useLocalSearchParams<{ dato?: string; maaltid?: string }>();
  const [date] = useState(() =>
    IsoDate.safeParse(params.dato).success && params.dato ? params.dato : localDateString(),
  );
  const [meal, setMeal] = useState<Meal>(() => {
    const p = Meal.safeParse(params.maaltid);
    return p.success ? p.data : mealForTime(new Date());
  });
  const [mode, setMode] = useState<LogMode>('text');
  const [text, setText] = useState('');
  const [locked, setLocked] = useState(false);
  const [review, setReview] = useState<{ result: ParseResult; source: AiLogSource } | null>(null);

  const showResult = useCallback((result: ParseResult, source: AiLogSource) => {
    setLocked(false);
    setReview({ result, source });
  }, []);

  const retry = useCallback(() => {
    if (review) setMode(MODE_FOR_SOURCE[review.source]);
    setReview(null);
  }, [review]);

  // Android back button: from the review, go back to the input (like "Prøv igen") instead of
  // leaving the screen. Elsewhere the default (back to the diary) applies; a running
  // recording is stopped and deleted when the screen closes.
  useEffect(() => {
    if (!review) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      retry();
      return true;
    });
    return () => sub.remove();
  }, [review, retry]);

  if (review) {
    return (
      <Screen>
        <Title>{da.review.title}</Title>
        <ReviewView
          result={review.result}
          logSource={review.source}
          date={date}
          meal={meal}
          onMealChange={setMeal}
          onRetry={retry}
          onSaved={goToDiary}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Button label={`← ${da.log.back}`} variant="secondary" onPress={() => goToDiary()} />
      <Title>{da.log.title}</Title>
      <ModeTabs
        value={mode}
        onChange={(m) => {
          setLocked(false);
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
        />
      ) : mode === 'photo' || mode === 'photoVoice' ? (
        <PhotoPanel
          key={mode}
          withVoice={mode === 'photoVoice'}
          meal={meal}
          onParsed={showResult}
          onBusyChange={setLocked}
        />
      ) : (
        <TextPanel
          text={text}
          onTextChange={setText}
          meal={meal}
          onParsed={(r) => showResult(r, 'text')}
          onBusyChange={setLocked}
        />
      )}
    </Screen>
  );
}
