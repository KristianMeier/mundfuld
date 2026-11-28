import { describe, expect, it } from 'vitest';
import { burnedKcal, kcalBudget, NewActivity } from './activities.js';
import {
  BETA_FEATURES,
  BetaFeatures,
  hasBetaFeature,
  knownBetaFeatures,
  withBetaFeature,
} from './beta.js';
import { ProfilePatchInput } from './me.js';

describe('beta features', () => {
  it('knows garmin', () => {
    expect(BETA_FEATURES).toContain('garmin');
  });

  it('validates the list against the known keys', () => {
    expect(BetaFeatures.safeParse([]).success).toBe(true);
    expect(BetaFeatures.safeParse(['garmin']).success).toBe(true);
    expect(BetaFeatures.safeParse(['strava']).success).toBe(false);
    expect(BetaFeatures.safeParse(['garmin', 'garmin']).success).toBe(false);
    expect(BetaFeatures.safeParse('garmin').success).toBe(false);
  });

  it('drops unknown or duplicated keys read from the database', () => {
    expect(knownBetaFeatures(['old-feature', 'garmin', 'garmin'])).toEqual(['garmin']);
    expect(knownBetaFeatures(null)).toEqual([]);
  });

  it('switches one feature on and off', () => {
    expect(withBetaFeature([], 'garmin', true)).toEqual(['garmin']);
    expect(withBetaFeature(['garmin'], 'garmin', true)).toEqual(['garmin']);
    expect(withBetaFeature(['garmin'], 'garmin', false)).toEqual([]);
    expect(hasBetaFeature({ betaFeatures: ['garmin'] }, 'garmin')).toBe(true);
    expect(hasBetaFeature(null, 'garmin')).toBe(false);
  });
});

describe('ProfilePatchInput', () => {
  it('takes either setting, or both', () => {
    expect(ProfilePatchInput.safeParse({ autoSendTranscript: true }).success).toBe(true);
    expect(ProfilePatchInput.safeParse({ betaFeatures: ['garmin'] }).success).toBe(true);
    expect(
      ProfilePatchInput.safeParse({ autoSendTranscript: false, betaFeatures: [] }).success,
    ).toBe(true);
  });

  it('rejects an empty patch and unknown features', () => {
    expect(ProfilePatchInput.safeParse({}).success).toBe(false);
    expect(ProfilePatchInput.safeParse({ betaFeatures: ['x'] }).success).toBe(false);
  });
});

describe('activities', () => {
  const run = {
    date: '2026-11-22',
    startedAt: '2026-11-22T07:30:00.000Z',
    sport: 'running',
    durationS: 2712,
    kcal: 512,
  };

  it('accepts a parsed activity and rejects broken ones', () => {
    expect(NewActivity.safeParse(run).success).toBe(true);
    expect(NewActivity.safeParse({ ...run, kcal: null }).success).toBe(true);
    expect(NewActivity.safeParse({ ...run, startedAt: '2026-11-22 07:30' }).success).toBe(false);
    expect(NewActivity.safeParse({ ...run, durationS: 0 }).success).toBe(false);
    expect(NewActivity.safeParse({ ...run, kcal: -5 }).success).toBe(false);
    expect(NewActivity.safeParse({ ...run, kcal: 99_999 }).success).toBe(false);
    expect(NewActivity.safeParse({ ...run, sport: 'Løb!' }).success).toBe(false);
  });

  it('adds burned kcal to the user’s own target only', () => {
    expect(burnedKcal([{ kcal: 450 }, { kcal: null }, { kcal: 100 }])).toBe(550);
    expect(kcalBudget(2000, 550)).toBe(2550);
    expect(kcalBudget(null, 550)).toBeNull();
  });
});
