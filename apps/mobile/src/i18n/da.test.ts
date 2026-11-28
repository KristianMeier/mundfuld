import { da } from './da';

/** Every text in da.ts, functions called with sample arguments. */
function texts(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (typeof value === 'function') {
    try {
      texts((value as (...a: unknown[]) => unknown)(2, 'x', 'y'), out);
    } catch {
      // a text function that needs other arguments – its static parts are covered elsewhere
    }
  } else if (Array.isArray(value)) value.forEach((v) => texts(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => texts(v, out));
  return out;
}

const all = texts(da);

describe('app copy terminology', () => {
  it.each([
    ['no "beta" or "afprøver" wording (App Store 2.2)', /\bbeta\b|afprøv/i],
    ['"prøveadgang", not "demo" (App Store 2.2)', /\bdemo/i],
    ['"Adgangskode", not "kodeord"', /kodeord/i],
    ['"E-mail", not "email"', /\bemail\b/i],
    ['one spelling "Annuller"', /Annullér/],
    ['no "✓" in texts', /✓/],
    ['the app is "Mundfuld", not "Mundfuld.app"', /Mundfuld\.app/],
    ['no developer jargon', /Expo Go|\bbuild\b/],
    ['the tab is "Søg", not "Find mad"', /Find mad\b/],
    ['"Opskrift til portion"', /→ portion/],
  ])('%s', (_name, pattern) => {
    expect(all.filter((s) => pattern.test(s))).toEqual([]);
  });

  it('names the place tabs as the tab bar does', () => {
    expect(da.appName).toBe('Mundfuld');
    expect(da.search.title).toBe(da.tabs.search);
    expect(da.history.toDiary).toBe(`Gå til ${da.tabs.diary}`);
  });
});
