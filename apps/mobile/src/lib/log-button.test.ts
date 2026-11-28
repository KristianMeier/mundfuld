import { hasLogAccessory, iosMajorVersion } from './log-button';

describe('"Log mad" without the bottom accessory', () => {
  it('reads the iOS major version', () => {
    expect(iosMajorVersion('ios', '18.5')).toBe(18);
    expect(iosMajorVersion('ios', '26.0.1')).toBe(26);
    expect(iosMajorVersion('web', '26')).toBe(0);
    expect(iosMajorVersion('ios', undefined)).toBe(0);
  });

  it('has the tab bar accessory only from iOS 26 (else Historik/Indstillinger get a bar button)', () => {
    expect(hasLogAccessory('ios', '26.1')).toBe(true);
    expect(hasLogAccessory('ios', '18.7')).toBe(false);
    expect(hasLogAccessory('web', '')).toBe(false);
  });
});
