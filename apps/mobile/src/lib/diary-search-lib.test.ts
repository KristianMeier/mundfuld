import {
  amountFrom,
  changeUnit,
  entryAmountText,
  initialAmountState,
  parseDaNumber,
  stepAmount,
} from './amount';
import { ApiError, createApiClient } from './api';
import { addDays, dateParam, isValidDateString } from './dates';
import { kcalError, optionalInt, proteinInvalid } from './goals';

const units = [{ unit: 'skive', grams: 45 }];

describe('amount', () => {
  it('starts with a slice/piece unit, else 100 g, or keeps an existing amount', () => {
    expect(initialAmountState(units)).toEqual({ unit: 'skive', countText: '1' });
    expect(initialAmountState([])).toEqual({ unit: 'g', countText: '100' });
    expect(initialAmountState(units, { grams: 67.5, unit: 'skive', unitCount: 1.5 })).toEqual({
      unit: 'skive',
      countText: '1,5',
    });
    expect(initialAmountState([], { grams: 90, unit: 'skive', unitCount: 2 })).toEqual({
      unit: 'g',
      countText: '90',
    });
  });

  it('turns the state into grams, unit and count, and rejects invalid amounts', () => {
    expect(amountFrom({ unit: 'skive', countText: '2' }, units)).toEqual({
      grams: 90,
      unit: 'skive',
      unitCount: 2,
    });
    expect(amountFrom({ unit: 'g', countText: '82,5' }, units)).toEqual({
      grams: 82.5,
      unit: null,
      unitCount: null,
    });
    expect(amountFrom({ unit: 'g', countText: '0' }, units)).toBeNull();
    expect(amountFrom({ unit: 'g', countText: '6000' }, units)).toBeNull();
    expect(amountFrom({ unit: 'g', countText: 'abc' }, units)).toBeNull();
    expect(amountFrom({ unit: 'kop', countText: '1' }, units)).toBeNull();
  });

  it('keeps the amount when the unit changes and steps by 10 g or half a unit', () => {
    expect(changeUnit({ unit: 'g', countText: '100' }, 'skive', units)).toEqual({
      unit: 'skive',
      countText: '2',
    });
    expect(changeUnit({ unit: 'skive', countText: '2' }, 'g', units)).toEqual({
      unit: 'g',
      countText: '90',
    });
    expect(stepAmount({ unit: 'g', countText: '100' }, 1).countText).toBe('110');
    expect(stepAmount({ unit: 'skive', countText: '1' }, -1).countText).toBe('0,5');
    expect(stepAmount({ unit: 'skive', countText: '0,5' }, -1).countText).toBe('0,5');
  });

  it('formats entry amounts like the web diary', () => {
    expect(entryAmountText({ grams: 90, unit: 'skive', unitCount: 2 })).toBe('2 skiver · 90 g');
    expect(entryAmountText({ grams: 45, unit: 'skive', unitCount: 1 })).toBe('1 skive · 45 g');
    expect(entryAmountText({ grams: 82.5, unit: null, unitCount: null })).toBe('82,5 g');
    expect(parseDaNumber(' 1,5 ')).toBe(1.5);
  });
});

describe('dates', () => {
  it('adds days across months and years and validates route params', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(dateParam('2026-11-26', 'x')).toBe('2026-11-26');
    expect(dateParam(['2026-11-25'], 'x')).toBe('2026-11-25');
    expect(dateParam('i går', 'fallback')).toBe('fallback');
    expect(dateParam(undefined, 'fallback')).toBe('fallback');
  });
});

describe('goals validation', () => {
  it('accepts empty fields and whole numbers within the limits', () => {
    expect(optionalInt('')).toBeNull();
    expect(optionalInt('2.000')).toBe(2000);
    expect(optionalInt('2000,5')).toBeUndefined();
    expect(kcalError(null)).toBeNull();
    expect(kcalError(1199)).toBe('kcalLow');
    expect(kcalError(6001)).toBe('kcalHigh');
    expect(kcalError(undefined)).toBe('kcalInvalid');
    expect(kcalError(2000)).toBeNull();
    expect(proteinInvalid(null)).toBe(false);
    expect(proteinInvalid(19)).toBe(true);
    expect(proteinInvalid(401)).toBe(true);
    expect(proteinInvalid(120)).toBe(false);
  });
});

describe('api client (M11 step 2 methods)', () => {
  function setup(status: number, body: unknown) {
    const calls: { url: string; init: RequestInit }[] = [];
    const api = createApiClient({
      baseUrl: 'https://www.mundfuld.app',
      getCookie: () => 'c=1',
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return body === null
          ? new Response(null, { status })
          : new Response(JSON.stringify(body), { status });
      }) as unknown as typeof fetch,
    });
    return { api, calls };
  }

  it('patches and deletes entries and handles 204', async () => {
    const del = setup(204, null);
    await expect(del.api.deleteEntry('abc')).resolves.toBeUndefined();
    expect(del.calls[0]?.init.method).toBe('DELETE');
    expect(del.calls[0]?.url).toBe('https://www.mundfuld.app/api/diary/entries/abc');

    const patch = setup(404, { error: { code: 'NOT_FOUND', message: 'Findes ikke.' } });
    await expect(patch.api.patchEntry('abc', { meal: 'lunch' })).rejects.toBeInstanceOf(ApiError);
    expect(patch.calls[0]?.init.method).toBe('PATCH');
    expect(JSON.parse(String(patch.calls[0]?.init.body))).toEqual({ meal: 'lunch' });
  });

  it('encodes search queries and uses PUT for goals', async () => {
    const search = setup(200, { items: [] });
    await search.api.searchFoods('æble & pære');
    expect(search.calls[0]?.url).toBe(
      'https://www.mundfuld.app/api/foods/search?q=%C3%A6ble%20%26%20p%C3%A6re',
    );
    const goals = setup(200, {
      profile: {
        kcalTarget: 2000,
        proteinGTarget: null,
        autoSendTranscript: false,
        betaFeatures: [],
      },
    });
    await expect(goals.api.saveGoals({ kcalTarget: 2000, proteinGTarget: null })).resolves.toEqual({
      kcalTarget: 2000,
      proteinGTarget: null,
      autoSendTranscript: false,
      betaFeatures: [],
    });
    expect(goals.calls[0]?.init.method).toBe('PUT');
    expect(goals.calls[0]?.url).toBe('https://www.mundfuld.app/api/profile');
  });

  it('adds and removes favourites', async () => {
    const add = setup(204, null);
    await add.api.setFavorite('f1', true);
    expect(add.calls[0]?.init.method).toBe('POST');
    expect(JSON.parse(String(add.calls[0]?.init.body))).toEqual({ foodId: 'f1' });
    const remove = setup(204, null);
    await remove.api.setFavorite('f1', false);
    expect(remove.calls[0]?.init.method).toBe('DELETE');
    expect(remove.calls[0]?.url).toBe('https://www.mundfuld.app/api/favorites/f1');
  });
});
