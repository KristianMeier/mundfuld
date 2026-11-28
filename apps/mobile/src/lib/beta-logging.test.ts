import type { FoodCandidate, ParseItem, ParseResult, RefineResult } from '@mundfuld/shared';
import { da } from '@/i18n/da';
import { ApiError, type ApiClient } from './api';
import { entryAmountText } from './amount';
import { formatNutrientGrams } from './format';
import {
  type NetworkProbe,
  type QueueStore,
  type QueuedLog,
  createOfflineQueue,
} from './offline-queue';
import {
  addIsoDays,
  amountLabel,
  applyRefine,
  entriesFrom,
  groupRows,
  moveGroup,
  rowsFrom,
} from './review';

const rugbroed: FoodCandidate = {
  foodId: '6f1c1f3e-8c7a-4a43-9d8e-0e1f2a3b4c5d',
  name: 'Rugbrød, fuldkorn',
  source: 'fcdb',
  score: 0.9,
  per100g: { kcal: 210, protein: 6, carbs: 38, fat: 2 },
  computed: { kcal: 189, protein: 5.4, carbs: 34.2, fat: 1.8 },
};
const skyr: FoodCandidate = {
  ...rugbroed,
  foodId: '7a2d2e4f-9d8b-4b54-8e9f-1f2a3b4c5d6e',
  name: 'Skyr',
};

function item(match: FoodCandidate, extra: Partial<ParseItem> = {}): ParseItem {
  return {
    aiName: match.name.toLowerCase(),
    quantity: { grams: 90 },
    aiConfidence: 'high',
    match,
    alternatives: [],
    needsReview: false,
    ...extra,
  };
}

const AI_ID = '0b9a8c7d-1e2f-4a3b-8c9d-0e1f2a3b4c5d';
function result(items: ParseItem[]): ParseResult {
  return { aiRequestId: AI_ID, items, skipped: [] };
}

describe('nutrient grams and topping wording (fixes)', () => {
  it('shows two decimals below 1 g', () => {
    expect(formatNutrientGrams(0.15)).toBe('0,15');
    expect(formatNutrientGrams(11.34)).toBe('11,3');
    expect(formatNutrientGrams(0)).toBe('0');
  });

  it('says "pålæg til 2 skiver" for toppings, plain "skiver" for bread', () => {
    const a = { grams: 35, unit: 'skive', unitCount: 2 };
    expect(amountLabel(a, 'Pålægsvarer')).toBe('pålæg til 2 skiver ≈ 35 g');
    expect(amountLabel(a, 'Brød')).toBe('2 skiver ≈ 35 g');
    expect(entryAmountText({ ...a, category: 'Pålægsvarer' })).toBe('pålæg til 2 skiver · 35 g');
  });

  it('names bæger/bægre', () => {
    expect(amountLabel({ grams: 450, unit: 'bæger', unitCount: 1 })).toBe('1 bæger ≈ 450 g');
    expect(amountLabel({ grams: 900, unit: 'bæger', unitCount: 2 })).toBe('2 bægre ≈ 900 g');
  });
});

describe('multiMeal grouping', () => {
  const rows = rowsFrom(
    result([
      item(rugbroed),
      item(skyr, { dateOffset: -1, meal: 'dinner' }),
      item(rugbroed, { meal: 'breakfast' }),
    ]),
  );
  const label = (o: number) => (o === 0 ? 'I dag' : `${o}`);

  it('sorts oldest day first and puts a header before each day/meal', () => {
    const g = groupRows(rows, 'lunch', label);
    expect(g.map((x) => x.header?.label ?? null)).toEqual([
      '-1 · Aftensmad',
      'I dag · Morgenmad',
      'I dag · Frokost',
    ]);
  });

  it('moves a whole group and saves each row with its own date and meal', () => {
    const moved = moveGroup(rows, { offset: -1, meal: 'dinner' }, 'lunch', {
      offset: -2,
      meal: 'snack',
    });
    const body = entriesFrom(moved, {
      date: '2026-11-28',
      meal: 'lunch',
      aiRequestId: AI_ID,
      logSource: 'text',
      perItem: { today: '2026-11-28' },
      placeId: '1b9a8c7d-1e2f-4a3b-8c9d-0e1f2a3b4c5d',
    });
    expect(body?.placeId).toBe('1b9a8c7d-1e2f-4a3b-8c9d-0e1f2a3b4c5d');
    expect(body?.items.map((i) => [i.date, i.meal])).toEqual([
      ['2026-11-28', 'lunch'],
      ['2026-11-26', 'snack'],
      ['2026-11-28', 'breakfast'],
    ]);
  });

  it('adds days on the date string', () => {
    expect(addIsoDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('applyRefine', () => {
  it('updates, replaces, removes and adds by index; keeps keys', () => {
    const rows = rowsFrom(result([item(rugbroed), item(skyr), item(rugbroed)]));
    const res: RefineResult = {
      aiRequestId: 'x',
      skipped: [],
      changes: [
        { op: 'update_quantity', index: 0, quantity: { grams: 45, unit: 'skive', unitCount: 1 } },
        { op: 'replace_item', index: 1, item: item(rugbroed) },
        { op: 'remove_item', index: 2 },
        { op: 'add_item', item: item(skyr) },
      ],
    };
    let n = 0;
    const out = applyRefine(rows, res, () => `new-${n++}`);
    expect(out.rows.map((r) => r.key)).toEqual([rows[0]?.key, rows[1]?.key, 'new-0']);
    expect(out.rows[0]?.amount).toEqual({ grams: 45, unit: 'skive', unitCount: 1 });
    expect(out.rows[1]?.candidate?.name).toBe('Rugbrød, fuldkorn');
    expect(out.removed).toEqual(['Rugbrød, fuldkorn']);
    expect([...out.changed.entries()]).toEqual([
      [rows[0]?.key, 'updated'],
      [rows[1]?.key, 'replaced'],
      ['new-0', 'added'],
    ]);
  });
});

describe('offline queue', () => {
  function memoryStore(): QueueStore & { saved: QueuedLog[]; deleted: string[]; cleared: number } {
    const s = {
      saved: [] as QueuedLog[],
      deleted: [] as string[],
      cleared: 0,
      load: async () => s.saved,
      save: async (items: QueuedLog[]) => {
        s.saved = items;
      },
      keepPhoto: async (_uri: string, id: string) => `file:///documents/offline-queue/${id}.jpg`,
      deleteFile: (uri: string) => void s.deleted.push(uri),
      clear: async () => {
        s.cleared += 1;
        s.saved = [];
      },
    };
    return s;
  }
  function network(online: { value: boolean }): NetworkProbe & { fire: () => void } {
    let cb: (() => void) | null = null;
    return {
      isOnline: async () => online.value,
      onOnline: (c) => {
        cb = c;
        return () => (cb = null);
      },
      fire: () => cb?.(),
    };
  }
  const parsed = result([item(rugbroed)]);

  it('keeps logs per user, sends them one by one when online and drops the photo after parsing', async () => {
    const store = memoryStore();
    const online = { value: false };
    const q = createOfflineQueue(store, network(online));
    const parseText = jest.fn(async () => parsed);
    const parseMedia = jest.fn(async () => parsed);
    const api = { parseText, parseMedia } as unknown as ApiClient;
    const base = { date: '2026-11-28', localTime: '2026-11-28T12:00' };
    await q.enqueue({ ...base, userId: 'u1', kind: 'text', text: 'to rugbrød' });
    await q.enqueue({ ...base, userId: 'u1', kind: 'photo', imageUri: 'file:///cache/a.jpg' });
    await q.enqueue({ ...base, userId: 'u2', kind: 'text', text: 'skyr' });

    await q.flush(api, 'u1'); // offline: nothing is sent
    expect(parseText).not.toHaveBeenCalled();

    online.value = true;
    await q.flush(api, 'u1');
    expect(parseText).toHaveBeenCalledWith({ text: 'to rugbrød', localTime: '2026-11-28T12:00' });
    expect(parseMedia).toHaveBeenCalledTimes(1);
    const mine = q.snapshot().items.filter((i) => i.userId === 'u1');
    expect(mine.map((i) => i.status)).toEqual(['ready', 'ready']);
    expect(mine[1]?.imageUri).toBeUndefined();
    expect(store.deleted).toHaveLength(1);
    // The other user's log was not sent.
    expect(q.snapshot().items.find((i) => i.userId === 'u2')?.status).toBe('waiting');

    await q.removeByAiRequestId(AI_ID);
    expect(q.snapshot().items.map((i) => i.userId)).toEqual(['u2']);
    await q.clear();
    expect(q.snapshot().items).toEqual([]);
    expect(store.cleared).toBe(1);
  });

  it('keeps RATE_LIMITED in the queue with a message and marks other errors failed', async () => {
    const q = createOfflineQueue(memoryStore(), network({ value: true }));
    const parseText = jest
      .fn()
      .mockRejectedValueOnce(new ApiError(429, 'RATE_LIMITED', 'Du har brugt dagens AI-kald.'))
      .mockRejectedValueOnce(new ApiError(400, 'VALIDATION_FAILED', 'Ugyldig tekst.'));
    const api = { parseText } as unknown as ApiClient;
    const base = { userId: 'u1', date: '2026-11-28', localTime: '2026-11-28T12:00' };
    await q.enqueue({ ...base, kind: 'text', text: 'a' });
    await q.flush(api, 'u1');
    expect(q.snapshot().items[0]).toMatchObject({
      status: 'waiting',
      error: da.offline.rateLimited('Du har brugt dagens AI-kald.'),
    });
    await q.flush(api, 'u1');
    expect(q.snapshot().items[0]).toMatchObject({ status: 'failed', error: 'Ugyldig tekst.' });
  });

  it('stops at a network error and leaves the log waiting', async () => {
    const q = createOfflineQueue(memoryStore(), network({ value: true }));
    const parseText = jest.fn().mockRejectedValue(new ApiError(0, 'NETWORK', 'x'));
    const api = { parseText } as unknown as ApiClient;
    await q.enqueue({
      userId: 'u1',
      date: '2026-11-28',
      localTime: '2026-11-28T12:00',
      kind: 'text',
      text: 'a',
    });
    await q.flush(api, 'u1');
    expect(q.snapshot().items[0]?.status).toBe('waiting');
    expect(q.snapshot().sending).toBeNull();
  });
});
