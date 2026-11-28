import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { HouseholdResponse, SharedMealSuggestion } from '@mundfuld/shared';
import { HouseholdService, invitationLink } from '../../core/api/household.service';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { formatDayDa } from '../../shared/format/date';
import { da } from '../../shared/i18n/da';
import { HouseholdSettings } from './household-settings';
import { HouseholdJoin } from './join';
import { ShareMealDialog } from './share-meal-dialog';
import { SharedMeals, scaledUnit } from './shared-meals';

// jsdom has no modal dialogs.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});

const TOKEN = 'abcdefghijABCDEFGHIJ0123456789_-abcdefghijk';

const HOUSEHOLD: HouseholdResponse = {
  household: {
    id: 'h1',
    members: [
      { id: 'me', firstName: 'Kristian', isMe: true, joinedAt: '2026-11-20T10:00:00.000Z' },
      { id: 'bo', firstName: 'Bo', isMe: false, joinedAt: '2026-11-21T10:00:00.000Z' },
    ],
  },
  invitations: [],
};

// FCDB values from apps/api/test/fixtures/fcdb-sample.json (Rugbrød 1671, Leverpostej 1010).
const SUGGESTION: SharedMealSuggestion = {
  id: 's1',
  fromFirstName: 'Bo',
  date: '2026-11-27',
  meal: 'dinner',
  createdAt: '2026-11-27T18:00:00.000Z',
  expiresAt: '2026-11-30T18:00:00.000Z',
  items: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      foodId: 'f1',
      foodName: 'Rugbrød, fuldkorn, industrifremstillet',
      source: 'fcdb',
      grams: 90,
      unit: 'skive',
      unitCount: 2,
      per100g: { kcal: 197.742, protein: 5.463, carbs: 36.466, fat: 1.454 },
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      foodId: 'f2',
      foodName: 'Leverpostej',
      source: 'fcdb',
      grams: 30,
      unit: null,
      unitCount: null,
      per100g: { kcal: 237.467, protein: 11.267, carbs: 4.7, fat: 19.2 },
    },
  ],
};

async function settle(fixture: { detectChanges(): void; whenStable(): Promise<unknown> }) {
  // Several chained awaits (auth → API → reload): let each one finish and re-render.
  for (let i = 0; i < 4; i += 1) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
  }
  fixture.detectChanges();
}

describe('invitationLink', () => {
  it('puts the token in the fragment, never the path or query', () => {
    expect(invitationLink('https://www.mundfuld.app', TOKEN)).toBe(
      `https://www.mundfuld.app/husstand#${TOKEN}`,
    );
  });
});

describe('scaledUnit', () => {
  it('scales the unit count with the grams, or drops the unit', () => {
    expect(scaledUnit({ grams: 90, unit: 'skive', unitCount: 2 }, 135)).toEqual({
      unit: 'skive',
      unitCount: 3,
    });
    expect(scaledUnit({ grams: 30, unit: null, unitCount: null }, 60)).toEqual({
      unit: null,
      unitCount: null,
    });
  });
});

describe('HouseholdSettings', () => {
  const api = { get: vi.fn(), invite: vi.fn(), revoke: vi.fn(), leave: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    api.get.mockResolvedValue(HOUSEHOLD);
    api.invite.mockResolvedValue({ id: 'i1', token: TOKEN, expiresAt: '2026-12-05T10:00:00.000Z' });
    api.leave.mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [HouseholdSettings],
      providers: [{ provide: HouseholdService, useValue: api }],
    }).compileComponents();
  });

  it('lists members by first name and makes a link with the token in the fragment', async () => {
    const fixture = TestBed.createComponent(HouseholdSettings);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const members = [...el.querySelectorAll('[data-role=member]')].map((m) =>
      m.textContent?.trim(),
    );
    expect(members).toEqual([da.household.me('Kristian'), 'Bo']);

    (el.querySelector('[data-testid=household-invite]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(api.invite).toHaveBeenCalled();
    const input = el.querySelector<HTMLInputElement>('#household-link');
    expect(input?.value).toMatch(new RegExp(`/husstand#${TOKEN}$`));
  });

  it('leaves the household after confirming', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = TestBed.createComponent(HouseholdSettings);
    await settle(fixture);
    api.get.mockResolvedValue({ household: null, invitations: [] });
    (
      (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid=household-leave]',
      ) as HTMLButtonElement
    ).click();
    await settle(fixture);
    expect(confirm).toHaveBeenCalledWith(da.household.leaveConfirm);
    expect(api.leave).toHaveBeenCalled();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid=household-empty]')
        ?.textContent,
    ).toContain(da.household.none);
    confirm.mockRestore();
  });
});

describe('HouseholdJoin', () => {
  const api = { preview: vi.fn(), accept: vi.fn() };
  const auth = { ensureLoaded: vi.fn() };
  const profiles = { load: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    api.preview.mockResolvedValue({
      inviterFirstName: 'Bo',
      memberCount: 1,
      expiresAt: '2026-12-05T10:00:00.000Z',
    });
    api.accept.mockResolvedValue(HOUSEHOLD);
    profiles.load.mockResolvedValue(null);
    await TestBed.configureTestingModule({
      imports: [HouseholdJoin],
      providers: [
        provideRouter([]),
        { provide: HouseholdService, useValue: api },
        { provide: AuthService, useValue: auth },
        { provide: ProfileService, useValue: profiles },
      ],
    }).compileComponents();
  });

  afterEach(() => history.replaceState(null, '', '/'));

  it('shows who invites, and joins only after "Ja, deltag"', async () => {
    history.replaceState(null, '', `/husstand#${TOKEN}`);
    auth.ensureLoaded.mockResolvedValue({ id: 'me' });
    const fixture = TestBed.createComponent(HouseholdJoin);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    expect(api.preview).toHaveBeenCalledWith(TOKEN);
    expect(el.querySelector('[data-testid=join-text]')?.textContent).toContain(
      da.household.joinText('Bo', 1),
    );
    expect(api.accept).not.toHaveBeenCalled();
    // The token is removed from the address bar once read.
    expect(location.hash).toBe('');

    (el.querySelector('[data-testid=join-accept]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(api.accept).toHaveBeenCalledWith(TOKEN);
    expect(profiles.load).toHaveBeenCalledWith(true);
    expect(el.querySelector('[data-testid=join-done]')?.textContent).toContain(da.household.joined);
  });

  it('asks a logged-out user to log in first and calls nothing', async () => {
    history.replaceState(null, '', `/husstand#${TOKEN}`);
    auth.ensureLoaded.mockResolvedValue(null);
    const fixture = TestBed.createComponent(HouseholdJoin);
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(da.household.loginFirst);
    expect(api.preview).not.toHaveBeenCalled();
  });

  it('rejects a link without a valid token', async () => {
    history.replaceState(null, '', '/husstand#kort');
    const fixture = TestBed.createComponent(HouseholdJoin);
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(da.household.noToken);
    expect(auth.ensureLoaded).not.toHaveBeenCalled();
  });
});

describe('ShareMealDialog', () => {
  const api = { get: vi.fn(), share: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    api.get.mockResolvedValue(HOUSEHOLD);
    api.share.mockResolvedValue(1);
    await TestBed.configureTestingModule({
      imports: [ShareMealDialog],
      providers: [provideRouter([]), { provide: HouseholdService, useValue: api }],
    }).compileComponents();
  });

  it('pre-selects the only other member and sends the meal as a suggestion', async () => {
    const fixture = TestBed.createComponent(ShareMealDialog);
    const shared = vi.fn();
    fixture.componentInstance.shared.subscribe(shared);
    fixture.detectChanges();
    await fixture.componentInstance.open('2026-11-27', 'dinner');
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const boxes = el.querySelectorAll<HTMLInputElement>('[data-role=share-member]');
    expect(boxes).toHaveLength(1);
    expect(boxes[0]?.checked).toBe(true);
    (el.querySelector('[data-testid=share-send]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(api.share).toHaveBeenCalledWith('2026-11-27', 'dinner', ['bo']);
    expect(shared).toHaveBeenCalledWith(da.household.shared('Bo'));
  });
});

describe('SharedMeals', () => {
  const api = { incoming: vi.fn(), acceptShare: vi.fn(), dismissShare: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    api.incoming.mockResolvedValue([SUGGESTION]);
    api.acceptShare.mockResolvedValue([]);
    api.dismissShare.mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [SharedMeals],
      providers: [{ provide: HouseholdService, useValue: api }],
    }).compileComponents();
  });

  it('saves the receiver’s own portion – adjusted grams, unticked items left out', async () => {
    const fixture = TestBed.createComponent(SharedMeals);
    const saved = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(
      da.household.suggestionFrom('Bo', da.diary.meals.dinner, formatDayDa('2026-11-27')),
    );

    // 1½ portion, then leave out the leverpostej.
    (
      el.querySelector(`button[aria-label="${da.household.portionLabel('1½')}"]`) as HTMLElement
    ).click();
    fixture.detectChanges();
    const liver = el.querySelector<HTMLInputElement>(
      `input[aria-label="${da.household.include('Leverpostej')}"]`,
    )!;
    liver.checked = false;
    liver.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el.textContent).toContain('267 kcal');

    (el.querySelector('[data-role=suggestion-save]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(api.acceptShare).toHaveBeenCalledWith('s1', {
      date: '2026-11-27',
      meal: 'dinner',
      items: [
        {
          itemId: '11111111-1111-4111-8111-111111111111',
          grams: 135,
          unit: 'skive',
          unitCount: 3,
        },
      ],
    });
    expect(saved).toHaveBeenCalled();
    expect(el.querySelector('[data-testid=shared-meals]')).toBeNull();
  });

  it('"Nej tak" removes the suggestion without saving anything', async () => {
    const fixture = TestBed.createComponent(SharedMeals);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-role=suggestion-dismiss]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(api.dismissShare).toHaveBeenCalledWith('s1');
    expect(api.acceptShare).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid=shared-meals]')).toBeNull();
  });
});
