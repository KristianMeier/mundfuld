import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import summary from './eval-summary.json';
import { HowItWorks, dateLabel, scoreLabel, textRows } from './how-it-works';

describe('HowItWorks', () => {
  async function render(loggedIn = false) {
    await TestBed.configureTestingModule({
      imports: [HowItWorks],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { isLoggedIn: computed(() => loggedIn), ensureLoaded: vi.fn() },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(HowItWorks);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('states the grounding rule and names both data sources', async () => {
    const text = (await render()).textContent ?? '';
    expect(text).toContain('AI’en finder maden. Tallene kommer fra databasen.');
    expect(text).toContain('Fødevaredatabanken');
    expect(text).toContain('Open Food Facts');
    expect(text).toMatch(/svaret har slet ikke et felt til det/);
  });

  it('shows the flow as an ordered list of seven steps', async () => {
    const steps = (await render()).querySelectorAll('[data-testid="flow"] > li');
    expect(steps).toHaveLength(7);
    expect(steps[0]?.getAttribute('data-who')).toBe('you');
    expect(steps[2]?.textContent).toContain('Claude');
  });

  it('shows the eval numbers from the generated summary, not hand-typed ones', async () => {
    const el = await render();
    const table = el.querySelector('[data-testid="text-evals"]')?.textContent ?? '';
    expect(table).toContain(`${summary.text.cases} danske sætninger`);
    expect(table).toContain(scoreLabel(summary.text.recall));
    expect(table).toContain(scoreLabel(summary.text.fcdbMatch));
    expect(table).toContain(dateLabel(summary.text.date));
    expect(table).toContain(summary.text.model);
    const photo = el.querySelector('[data-testid="photo-evals"]');
    expect(photo?.querySelectorAll('tbody tr')).toHaveLength(summary.photo.modes.length);
    expect(photo?.textContent).toContain('Billede + tale');
  });

  it('formats Danish scores, dates and costs', () => {
    expect(scoreLabel({ pct: 96, hits: 78, total: 81 })).toBe('96 % (78/81)');
    expect(scoreLabel(null)).toBe('–');
    expect(dateLabel('2026-11-27')).toBe('27. november 2026');
    const rows = textRows({
      ...summary,
      text: {
        ...summary.text,
        nonFood: null,
        latency: { medianMs: 2125, maxMs: 3974 },
        cost: { totalUsd: 0.167, perCaseUsd: 0.0025 },
      },
    });
    expect(rows.find((r) => r.label.startsWith('Ikke-mad'))).toBeUndefined();
    expect(rows.find((r) => r.label.startsWith('Svartid'))?.value).toBe('2,1 s / 4 s');
    expect(rows.find((r) => r.label.startsWith('Pris'))?.value).toMatch(/0,0025.*pr\. logning/);
  });

  it('shows the hard cases, the real misses and the FCDB limitation', async () => {
    const el = await render();
    const examples = el.querySelectorAll('[data-testid="examples"] > li');
    expect(examples).toHaveLength(summary.examples.length);
    expect(el.querySelector('[data-testid="examples"]')?.textContent).toContain('Er det rigtigt?');
    expect(el.querySelectorAll('[data-testid="misses"] > li')).toHaveLength(summary.misses.length);
    const limits = el.querySelector('[data-testid="limits"]')?.textContent ?? '';
    expect(limits).toContain('Frikadeller, brun sovs');
    expect(limits).toContain(`${summary.photo.cases} måltider`);
  });

  it('has one h1 and goes back to login when logged out, to the diary when logged in', async () => {
    const el = await render();
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    expect(el.querySelector('header a')?.getAttribute('href')).toBe('/login');
    TestBed.resetTestingModule();
    const inside = await render(true);
    expect(inside.querySelector('header a')?.getAttribute('href')).toBe('/');
    expect(inside.textContent).not.toContain('Prøv appen uden at oprette konto');
  });
});
