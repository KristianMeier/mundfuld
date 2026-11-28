import {
  betaFeaturesToSave,
  effectiveBetaFeatures,
  featureMode,
  optionalFeatures,
  profileForApp,
} from './build-features';

const table = { sources: 'always', refine: 'optional', household: 'off' };

describe('build features (src/config/features.json)', () => {
  it('reads modes, defaulting to off', () => {
    expect(featureMode('sources', table)).toBe('always');
    expect(featureMode('refine', table)).toBe('optional');
    expect(featureMode('garmin', table)).toBe('off');
  });

  it('shows "always" features, and "optional" ones only when switched on', () => {
    expect(effectiveBetaFeatures([], table)).toEqual(['sources']);
    expect(effectiveBetaFeatures(['refine', 'household'], table).sort()).toEqual([
      'refine',
      'sources',
    ]);
    expect(optionalFeatures(table)).toEqual(['refine']);
  });

  it('never drops switches the user set on the web when saving from the app', () => {
    expect(betaFeaturesToSave([], ['refine', 'household'], table)).toEqual(['household']);
    expect(betaFeaturesToSave(['refine'], ['household'], table).sort()).toEqual([
      'household',
      'refine',
    ]);
  });

  it('filters the profile', () => {
    const p = {
      kcalTarget: null,
      proteinGTarget: null,
      autoSendTranscript: false,
      betaFeatures: ['household', 'refine'],
    } as Parameters<typeof profileForApp>[0];
    expect(profileForApp(p, table)?.betaFeatures.sort()).toEqual(['refine', 'sources']);
    expect(profileForApp(null, table)).toBeNull();
  });

  it('the shipped App Store config only has sources on', () => {
    // jest/native-mocks.js mocks the config for the screen tests; read the real file here.
    const shipped = jest.requireActual('../config/features.json') as Record<string, unknown>;
    expect(effectiveBetaFeatures(['garmin', 'household', 'offline'], shipped)).toEqual(['sources']);
    expect(optionalFeatures(shipped)).toEqual([]);
  });
});
