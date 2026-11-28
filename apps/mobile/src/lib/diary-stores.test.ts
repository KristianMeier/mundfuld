import type { DiaryEntry } from '@mundfuld/shared';
import { Alert } from 'react-native';
import { dayWith, entry } from '@/test-utils/fake-api';
import { createDiaryCache, memoryStorage } from './diary-cache';
import { diaryDateStore, logParamsForDiary } from './diary-date-store';
import { diaryEvents, undoDeleteInput, withDiaryEvents } from './diary-events';
import { confirmEndDemo, demoHoursLeft, demoRowText } from './demo';
import { plateDetailRows, plateSummary } from './plate-summary';
import type { ApiClient } from './api';
import { da } from '@/i18n/da';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('diaryDateStore / logParamsForDiary', () => {
  afterEach(() => diaryDateStore.clear());
  const noon = new Date(2026, 10, 28, 12, 0);

  it('follows the clock when nothing is set or today is shown', () => {
    expect(logParamsForDiary(noon)).toEqual({ dato: '2026-11-28', maaltid: 'lunch' });
    diaryDateStore.set('2026-11-28', '2026-11-28');
    expect(logParamsForDiary(noon)).toEqual({ dato: '2026-11-28', maaltid: 'lunch' });
  });

  it('logs to another shown day with the diary default meal (aftensmad)', () => {
    diaryDateStore.set('2026-11-27', '2026-11-28');
    expect(logParamsForDiary(noon)).toEqual({ dato: '2026-11-27', maaltid: 'dinner' });
  });

  it('"today" set before midnight means the new today after midnight', () => {
    diaryDateStore.set('2026-11-27', '2026-11-27');
    const after = new Date(2026, 10, 28, 0, 30);
    expect(logParamsForDiary(after)).toEqual({ dato: '2026-11-28', maaltid: 'breakfast' });
  });
});

describe('diary cache', () => {
  const today = '2026-11-28';

  it('keeps days per user in memory and persists only today', async () => {
    const storage = memoryStorage();
    const cache = createDiaryCache(storage);
    cache.set('u1', dayWith('2026-11-27'), today);
    await flush();
    expect(storage.text).toBeNull();
    cache.set('u1', dayWith(today, [entry]), today);
    await flush();
    expect(JSON.parse(storage.text ?? '{}')).toMatchObject({ userId: 'u1', date: today });
    expect(cache.get('u1', '2026-11-27')?.date).toBe('2026-11-27');
    // Another user never sees them.
    expect(cache.get('u2', today)).toBeNull();
  });

  it('restores today from the file for the same user and day only', async () => {
    const storage = memoryStorage();
    createDiaryCache(storage).set('u1', dayWith(today, [entry]), today);
    await flush();
    const cold = createDiaryCache(memoryStorage(storage.text));
    expect(await cold.restore('u2', today)).toBeNull();
    expect(await cold.restore('u1', '2026-11-29')).toBeNull();
    const day = await cold.restore('u1', today);
    expect(day?.meals.breakfast.entries[0]?.foodName).toBe(entry.foodName);
    expect(cold.get('u1', today)).not.toBeNull();
  });

  it('ignores a broken file', async () => {
    const cold = createDiaryCache(memoryStorage('{"userId":"u1","date":"2026-11-28","day":{}}'));
    expect(await cold.restore('u1', today)).toBeNull();
    expect(await createDiaryCache(memoryStorage('not json')).restore('u1', today)).toBeNull();
  });

  it('clear() forgets memory and file, also a write still in flight', async () => {
    const storage = memoryStorage();
    const cache = createDiaryCache(storage);
    cache.set('u1', dayWith(today, [entry]), today);
    await cache.clear();
    await flush();
    expect(storage.text).toBeNull();
    expect(cache.get('u1', today)).toBeNull();
  });

  it('drops the oldest days beyond the limit', () => {
    const cache = createDiaryCache(memoryStorage(), 2);
    cache.set('u1', dayWith('2026-11-20'), today);
    cache.set('u1', dayWith('2026-11-21'), today);
    cache.set('u1', dayWith('2026-11-22'), today);
    expect(cache.get('u1', '2026-11-20')).toBeNull();
    expect(cache.get('u1', '2026-11-22')).not.toBeNull();
  });
});

describe('diary events', () => {
  afterEach(() => diaryEvents.clear());

  it('reports entries created through the API client, once', async () => {
    const api = {
      saveEntries: jest.fn(async () => ({ entries: [{ ...entry, id: 'a' }] })),
      copyMeal: jest.fn(async () => [{ ...entry, id: 'b' }]),
      acceptShare: jest.fn(async () => [{ ...entry, id: 'c' }]),
    } as unknown as ApiClient;
    const wrapped = withDiaryEvents(api);
    await wrapped.saveEntries({ date: '2026-11-28', meal: 'lunch', items: [] as never });
    await wrapped.copyMeal({ fromDate: '2026-11-27', toDate: '2026-11-28', meal: 'lunch' });
    await wrapped.acceptShare('s', {} as never);
    expect([...diaryEvents.takeSaved()].sort()).toEqual(['a', 'b', 'c']);
    expect(diaryEvents.takeSaved().size).toBe(0);
  });

  it('hands a deleted entry over once', () => {
    diaryEvents.deleted(entry);
    expect(diaryEvents.takeDeleted()).toBe(entry);
    expect(diaryEvents.takeDeleted()).toBeNull();
  });

  it('undo re-creates the same food, amount, meal, day and source', () => {
    const e: DiaryEntry = { ...entry, logSource: 'voice' };
    expect(undoDeleteInput(e)).toEqual({
      date: e.date,
      meal: 'breakfast',
      items: [{ foodId: e.foodId, grams: 90, unit: 'skive', unitCount: 2, logSource: 'voice' }],
    });
  });
});

describe('demo helpers', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');

  it('counts whole hours left', () => {
    expect(demoHoursLeft('2026-11-29T11:10:00Z', now)).toBe(24);
    expect(demoHoursLeft('2026-11-28T12:20:00Z', now)).toBe(1);
    expect(demoHoursLeft('2026-11-28T11:00:00Z', now)).toBe(0);
    expect(demoHoursLeft(null, now)).toBeNull();
    expect(demoRowText('2026-11-29T11:00:00Z', now)).toBe('Prøveadgang – slettes om 23 t');
    expect(demoRowText(null, now)).toBe(da.diaryExtra.demo.rowNoTime);
  });

  function answerAlert(choice: string) {
    return jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons) => {
      buttons?.find((b) => b.text === choice)?.onPress?.();
    });
  }

  it('asks first, then deletes the demo and signs out', async () => {
    const api = { deleteAccount: jest.fn(async () => undefined) };
    const signOut = jest.fn(async () => undefined);
    const onConfirmed = jest.fn(() => expect(api.deleteAccount).not.toHaveBeenCalled());
    answerAlert(da.diaryExtra.demo.confirmLogout);
    await expect(confirmEndDemo({ api, signOut, onConfirmed }, 'login')).resolves.toBe(true);
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    expect(api.deleteAccount).toHaveBeenCalled();
    expect(signOut).toHaveBeenCalled();
  });

  it('does nothing when cancelled, and keeps the session when the delete fails', async () => {
    const api = { deleteAccount: jest.fn(async () => undefined) };
    const signOut = jest.fn(async () => undefined);
    const onConfirmed = jest.fn();
    answerAlert(da.common.cancel);
    await expect(confirmEndDemo({ api, signOut, onConfirmed })).resolves.toBe(false);
    expect(onConfirmed).not.toHaveBeenCalled();
    expect(api.deleteAccount).not.toHaveBeenCalled();

    api.deleteAccount.mockRejectedValueOnce(new Error('Ingen forbindelse'));
    answerAlert(da.diaryExtra.demo.confirmCreate);
    await expect(confirmEndDemo({ api, signOut })).rejects.toThrow('Ingen forbindelse');
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe('plate summary', () => {
  it('reads the plate as one sentence', () => {
    const day = dayWith('2026-11-28', [entry]);
    expect(plateSummary(day)).toBe(
      '189 af 2.000 kcal spist. 1.811 kcal tilbage. Protein 5,4 af 90 gram. Kulhydrat 34,2 gram. Fedt 1,8 gram.',
    );
    const noGoals = { ...day, targets: { kcal: null, protein: null } };
    expect(plateSummary(noGoals)).toBe(
      '189 kcal spist. Protein 5,4 gram. Kulhydrat 34,2 gram. Fedt 1,8 gram.',
    );
  });

  it('lists each number against its goal, and burned kcal from the watch', () => {
    const rows = plateDetailRows(dayWith('2026-11-28', [entry]), 300);
    expect(rows.energy).toEqual([
      { label: 'Kalorier', value: '189 af 2.300 kcal' },
      { label: 'Forbrændt ifølge uret', value: '300 kcal' },
      { label: da.diary.targetLabel, value: '2.111 kcal tilbage' },
    ]);
    expect(rows.macros[0]).toEqual({ label: da.diary.protein, value: '5,4 af 90 g' });
    expect(rows.macros[1]).toEqual({ label: da.diary.carbs, value: '34,2 g' });
  });
});
