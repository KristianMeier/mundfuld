import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EntriesResponse, ParseResult } from '@mundfuld/shared';
import { foodId } from '../../test/foods.js';
import { createTestApp, signUp } from '../../test/test-app.js';
import {
  type FoodParser,
  type ParseCallResult,
  type ParseMessageInput,
  REPORT_FOOD_ITEMS_MULTI_SCHEMA,
  buildParseMessage,
  mockParse,
} from '../services/claude.js';
import type { AppDb } from '../services/food-search.js';
import { MULTI_MEAL_TOO_OLD_NOTE, itemWhen } from '../services/log-parse.js';

let app: Express;
let db: AppDb;
let close: () => Promise<void>;

let answer: (input: ParseMessageInput) => ParseCallResult['output'];
const calls: ParseMessageInput[] = [];
const parser: FoodParser = {
  model: 'fake-model',
  parse: (input) => {
    calls.push(input);
    return Promise.resolve({
      output: answer(input),
      model: 'fake-model',
      inputTokens: 1,
      outputTokens: 1,
    });
  },
};

beforeAll(async () => {
  ({ app, db, close } = await createTestApp({ parser }));
}, 60_000);
afterAll(() => close());
beforeEach(() => {
  calls.length = 0;
  answer = (input) => mockParse(input.text ?? '', input.multiMeal === true);
});

async function user(multiMeal: boolean) {
  const { agent } = await signUp(app);
  if (multiMeal) {
    expect((await agent.patch('/api/profile').send({ betaFeatures: ['multiMeal'] })).status).toBe(
      200,
    );
  }
  return agent;
}

const text = 'i går aftes leverpostej og til morgenmad rugbrød og kaffe';

describe('beta "multiMeal" on POST /api/log/parse', () => {
  it('without the switch: no time fields asked for or returned', async () => {
    const agent = await user(false);
    const res = await agent.post('/api/log/parse').send({ text, localTime: '2026-11-28T09:30' });
    expect(res.status).toBe(200);
    expect(calls[0]?.multiMeal).toBeUndefined();
    const out = ParseResult.parse(res.body);
    expect(out.items.every((i) => i.dateOffset === undefined && i.meal === undefined)).toBe(true);
  });

  it('with the switch: items carry dateOffset and meal; no time word = chosen date and meal', async () => {
    const agent = await user(true);
    const res = await agent.post('/api/log/parse').send({ text, localTime: '2026-11-28T09:30' });
    expect(res.status).toBe(200);
    expect(calls[0]?.multiMeal).toBe(true);
    const out = ParseResult.parse(res.body);
    const byName = Object.fromEntries(out.items.map((i) => [i.aiName, i]));
    expect(byName['leverpostej']).toMatchObject({ dateOffset: -1, meal: 'dinner' });
    expect(byName['rugbrød']).toMatchObject({ meal: 'breakfast' });
    expect(byName['rugbrød']?.dateOffset).toBeUndefined();
    expect(byName['kaffe']?.dateOffset).toBeUndefined();
    expect(byName['kaffe']?.meal).toBeUndefined();
  });

  it('more than 7 days back goes on today with a note; the future becomes today', async () => {
    const agent = await user(true);
    answer = () => ({
      items: [
        { name_da: 'leverpostej', grams: 30, confidence: 'medium', date_offset: -10 },
        { name_da: 'rugbrød', grams: 45, confidence: 'medium', date_offset: 2, meal: 'lunch' },
      ],
      note: 'Antog almindelig leverpostej.',
    });
    const res = await agent
      .post('/api/log/parse')
      .send({ text: 'x', localTime: '2026-11-28T12:00' });
    const out = ParseResult.parse(res.body);
    expect(out.items[0]?.dateOffset).toBeUndefined();
    expect(out.items[1]).toMatchObject({ meal: 'lunch' });
    expect(out.items[1]?.dateOffset).toBeUndefined();
    expect(out.note).toBe(`Antog almindelig leverpostej. ${MULTI_MEAL_TOO_OLD_NOTE}`);
  });

  it('saves each item on its own date and meal in one request', async () => {
    const agent = await user(true);
    const parsed = ParseResult.parse(
      (await agent.post('/api/log/parse').send({ text, localTime: '2026-11-28T09:30' })).body,
    );
    const res = await agent.post('/api/diary/entries').send({
      date: '2026-11-28',
      meal: 'breakfast',
      aiRequestId: parsed.aiRequestId,
      items: [
        {
          foodId: await foodId(db, '1010'),
          grams: 30,
          logSource: 'text',
          date: '2026-11-27',
          meal: 'dinner',
        },
        { foodId: await foodId(db, '1671'), grams: 45, logSource: 'text' },
      ],
    });
    expect(res.status).toBe(201);
    const entries = EntriesResponse.parse(res.body).entries;
    expect(entries.map((e) => [e.date, e.meal])).toEqual([
      ['2026-11-27', 'dinner'],
      ['2026-11-28', 'breakfast'],
    ]);
  });
});

describe('itemWhen', () => {
  const base = { name_da: 'x', grams: 1, confidence: 'high' as const };
  it('sanitises offsets', () => {
    expect(itemWhen({ ...base, date_offset: -1.2 }).when).toEqual({ dateOffset: -1 });
    expect(itemWhen({ ...base, date_offset: 0, meal: 'snack' }).when).toEqual({ meal: 'snack' });
    expect(itemWhen({ ...base, date_offset: -7 }).when).toEqual({ dateOffset: -7 });
    expect(itemWhen({ ...base, date_offset: -8 })).toEqual({ when: {}, tooOld: true });
    expect(itemWhen({ ...base, date_offset: null }).when).toEqual({});
  });
});

describe('the multiMeal prompt', () => {
  it('adds the time instruction only with the flag and asks for date_offset/meal', () => {
    const input = {
      type: 'text' as const,
      text: 'i går aftes lasagne',
      localTime: '2026-11-28T09:30',
      meal: 'breakfast' as const,
      mealChosenByUser: false,
    };
    const plain = buildParseMessage(input).map((b) => (b.type === 'text' ? b.text : ''));
    expect(plain.join('\n')).not.toContain('date_offset');
    const multi = buildParseMessage({ ...input, multiMeal: true }).map((b) =>
      b.type === 'text' ? b.text : '',
    );
    expect(multi.join('\n')).toContain('date_offset');
    const props = REPORT_FOOD_ITEMS_MULTI_SCHEMA.properties.items.items.properties;
    expect(Object.keys(props)).toEqual(expect.arrayContaining(['date_offset', 'meal']));
  });
});
