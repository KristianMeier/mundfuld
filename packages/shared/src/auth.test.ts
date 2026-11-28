import { describe, expect, it } from 'vitest';
import { AuthProviders, ConsentInput, needsConsent } from './index.js';

describe('ConsentInput', () => {
  it('accepts only both answers set to true', () => {
    expect(ConsentInput.safeParse({ healthDataConsent: true, isAdult: true }).success).toBe(true);
    expect(ConsentInput.safeParse({ healthDataConsent: true, isAdult: false }).success).toBe(false);
    expect(ConsentInput.safeParse({ healthDataConsent: 'true', isAdult: true }).success).toBe(
      false,
    );
    expect(ConsentInput.safeParse({}).success).toBe(false);
  });
});

describe('AuthProviders', () => {
  it('requires both flags', () => {
    expect(AuthProviders.safeParse({ google: true, apple: false }).success).toBe(true);
    expect(AuthProviders.safeParse({ google: true }).success).toBe(false);
  });
});

describe('needsConsent', () => {
  it('is false only when both timestamps are set', () => {
    const at = '2026-11-28T10:00:00.000Z';
    expect(needsConsent({ healthDataConsentAt: at, adultConfirmedAt: at })).toBe(false);
    expect(needsConsent({ healthDataConsentAt: at, adultConfirmedAt: null })).toBe(true);
    expect(needsConsent({ healthDataConsentAt: null, adultConfirmedAt: at })).toBe(true);
    expect(needsConsent({})).toBe(true);
  });
});
