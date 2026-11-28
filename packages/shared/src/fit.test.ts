import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NewActivitiesInput } from './activities.js';
import { FitParseError, localDateOf, parseFitActivities } from './fit.js';

// Real FIT files written by Garmin's SDK encoder (scripts/make-fit-fixtures.ts).
const fixture = (name: string) =>
  new Uint8Array(readFileSync(join(import.meta.dirname, '../test/fixtures/fit', name)));

const utc = () => 0;

describe('parseFitActivities', () => {
  it('summarises a run: local date, start, sport, timer duration and total_calories', () => {
    const activities = parseFitActivities(fixture('run-gps.fit'));
    expect(activities).toEqual([
      {
        date: '2026-11-22',
        startedAt: '2026-11-22T07:30:00.000Z',
        sport: 'running',
        durationS: 2712,
        kcal: 512,
      },
    ]);
  });

  it('never returns GPS, heart rate or other record data', () => {
    const text = JSON.stringify(parseFitActivities(fixture('run-gps.fit')));
    expect(text).not.toMatch(/position|lat|long|heart|record|distance/i);
    const [a] = parseFitActivities(fixture('run-gps.fit'));
    expect(Object.keys(a ?? {}).sort()).toEqual([
      'date',
      'durationS',
      'kcal',
      'sport',
      'startedAt',
    ]);
  });

  it('uses the watch’s local time from the file for the date (00:30 local = next day)', () => {
    // Even if the device running the parser is in UTC.
    const [ride] = parseFitActivities(fixture('late-ride.fit'), { fallbackOffsetMinutes: utc });
    expect(ride).toMatchObject({
      date: '2026-11-23',
      startedAt: '2026-11-22T23:30:00.000Z',
      sport: 'cycling',
      durationS: 3600,
      kcal: 630,
    });
  });

  it('returns one activity per session and null kcal when the file has none', () => {
    const activities = parseFitActivities(fixture('multisport.fit'), {
      fallbackOffsetMinutes: () => 120, // no local time in the file → the device's zone
    });
    expect(activities).toEqual([
      {
        date: '2026-06-14',
        startedAt: '2026-06-14T06:00:00.000Z',
        sport: 'swimming',
        durationS: 1500,
        kcal: null,
      },
      {
        date: '2026-06-14',
        startedAt: '2026-06-14T06:30:00.000Z',
        sport: 'cycling',
        durationS: 4380,
        kcal: 980,
      },
    ]);
  });

  it('falls back to the device time zone when the file has no local time', () => {
    const [swim] = parseFitActivities(fixture('multisport.fit'), {
      fallbackOffsetMinutes: () => -7 * 60,
    });
    expect(swim?.date).toBe('2026-06-13'); // 06:00 UTC = 23:00 the day before at UTC−7
  });

  it('produces exactly what POST /api/activities accepts', () => {
    for (const name of ['run-gps.fit', 'late-ride.fit', 'multisport.fit']) {
      const activities = parseFitActivities(fixture(name));
      expect(NewActivitiesInput.safeParse({ activities }).success, name).toBe(true);
    }
  });

  it('accepts an ArrayBuffer (what FileReader / fetch give)', () => {
    const bytes = fixture('late-ride.fit');
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    expect(parseFitActivities(buffer, { fallbackOffsetMinutes: utc })).toHaveLength(1);
  });

  it.each([
    ['a non-FIT file', new TextEncoder().encode('{"not":"a fit file"}'), 'NOT_FIT'],
    ['an empty file', new Uint8Array(), 'NOT_FIT'],
    ['a FIT file without a session', fixture('no-session.fit'), 'NO_ACTIVITY'],
    [
      'a damaged FIT file',
      (() => {
        const b = fixture('run-gps.fit');
        b[60] = (b[60] ?? 0) ^ 0xff; // flip a data byte → the CRC no longer matches
        return b;
      })(),
      'CORRUPT',
    ],
    ['a truncated FIT file', fixture('run-gps.fit').slice(0, 200), 'CORRUPT'],
  ])('rejects %s', (_name, bytes, code) => {
    let error: unknown;
    try {
      parseFitActivities(bytes);
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(FitParseError);
    expect((error as FitParseError).code).toBe(code);
  });
});

describe('localDateOf', () => {
  it('shifts by the offset in UTC arithmetic', () => {
    const d = new Date('2026-03-29T22:30:00Z');
    expect(localDateOf(d, 0)).toBe('2026-03-29');
    expect(localDateOf(d, 2 * 3600)).toBe('2026-03-30');
    expect(localDateOf(d, -10 * 3600)).toBe('2026-03-29');
  });
});
