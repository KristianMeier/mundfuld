import { NavigationError } from '@angular/router';
import { isChunkLoadError, reloadOnStaleChunk } from './stale-chunks';

describe('stale chunk reload', () => {
  function deps(start = 100_000) {
    const store = new Map<string, string>();
    let now = start;
    return {
      assign: vi.fn(),
      storage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      },
      now: () => now,
      tick: (ms: number) => (now += ms),
    };
  }
  const chromeError = new TypeError(
    'Failed to fetch dynamically imported module: https://www.mundfuld.app/chunk-OLD.js',
  );

  it('recognises the chunk load errors of Chrome, Safari and Firefox', () => {
    expect(isChunkLoadError(chromeError)).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
  });

  it('reloads the target URL once, then not again within 10 s', () => {
    const d = deps();
    const event = new NavigationError(1, '/historik', chromeError);
    reloadOnStaleChunk(event, d);
    expect(d.assign).toHaveBeenCalledExactlyOnceWith('/historik');
    d.tick(5_000);
    reloadOnStaleChunk(event, d);
    expect(d.assign).toHaveBeenCalledTimes(1);
    d.tick(6_000);
    reloadOnStaleChunk(event, d);
    expect(d.assign).toHaveBeenCalledTimes(2);
  });

  it('ignores other navigation errors', () => {
    const d = deps();
    reloadOnStaleChunk(new NavigationError(1, '/', new Error('boom')), d);
    expect(d.assign).not.toHaveBeenCalled();
  });
});
