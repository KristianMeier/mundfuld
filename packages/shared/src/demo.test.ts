import { describe, expect, it } from 'vitest';
import { isDemoLogin } from './demo.js';

describe('isDemoLogin', () => {
  it('accepts demo/demo, ignoring case and spaces in the username', () => {
    expect(isDemoLogin('demo', 'demo')).toBe(true);
    expect(isDemoLogin(' Demo ', 'demo')).toBe(true);
  });

  it('rejects anything else', () => {
    expect(isDemoLogin('demo', 'Demo')).toBe(false);
    expect(isDemoLogin('demo@mundfuld.app', 'demo')).toBe(false);
    expect(isDemoLogin('demo', '')).toBe(false);
  });
});
