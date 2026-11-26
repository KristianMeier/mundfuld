import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { GoalResultSchema } from '@mundfuld/shared';
import { ProfileService } from '../../core/api/profile.service';
import { da } from '../../shared/i18n/da';
import { Onboarding } from './onboarding';

const result: GoalResultSchema = {
  age: 34,
  bmr: 1823,
  tdee: 2825,
  kcalTarget: 2275,
  proteinG: 136,
  carbsG: 238,
  fatG: 76,
  limitedBySafetyFloor: false,
};

describe('Onboarding', () => {
  const calculate = vi.fn();
  const save = vi.fn().mockResolvedValue({});

  beforeEach(async () => {
    calculate.mockReset().mockResolvedValue(result);
    save.mockClear();
    await TestBed.configureTestingModule({
      imports: [Onboarding],
      providers: [provideRouter([]), { provide: ProfileService, useValue: { calculate, save } }],
    }).compileComponents();
  });

  async function setup() {
    const fixture = TestBed.createComponent(Onboarding);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    const type = async (id: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await settle();
    };
    const pick = async (name: string, index: number) => {
      el.querySelectorAll<HTMLInputElement>(`input[name=${name}]`)[index]!.click();
      await settle();
    };
    const button = async (label: string) => {
      const b = [...el.querySelectorAll('button')].find((x) => x.textContent?.includes(label))!;
      b.click();
      await settle();
    };
    return { el, type, pick, button, settle };
  }

  it('validates step 1 before moving on', async () => {
    const { el, button } = await setup();
    await button(da.common.next);
    expect(el.textContent).toContain(da.onboarding.stepOf(1, 3));
    expect(el.textContent).toContain(da.onboarding.errors.birthYear);
  });

  it('walks through three steps, shows the goal and saves with a Danish decimal weight', async () => {
    const { el, type, pick, button } = await setup();
    await pick('sex', 1); // male
    await type('birthYear', '1992');
    await type('height', '182');
    await type('weight', '85,5');
    await button(da.common.next);
    await pick('activity', 2); // 1.55
    await button(da.common.next);
    await pick('goal', 0); // lose
    await pick('pace', 1); // 0.5

    expect(calculate).toHaveBeenLastCalledWith({
      sex: 'male',
      birthYear: 1992,
      heightCm: 182,
      weightKg: 85.5,
      activityFactor: 1.55,
      goal: 'lose',
      paceKgPerWeek: 0.5,
    });
    expect(el.querySelector('[data-testid=result]')?.textContent).toContain('2.275');

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await button(da.onboarding.save);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        weightKg: 85.5,
        localDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      }),
    );
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('shows the safety note when the floor was applied', async () => {
    calculate.mockResolvedValue({ ...result, kcalTarget: 1200, limitedBySafetyFloor: true });
    const { el, type, pick, button } = await setup();
    await pick('sex', 0);
    await type('birthYear', '1966');
    await type('height', '155');
    await type('weight', '50');
    await button(da.common.next);
    await pick('activity', 0);
    await button(da.common.next);
    await pick('goal', 0);
    expect(el.querySelector('[data-testid=safety-note]')?.textContent).toContain(
      da.onboarding.safetyNote,
    );
  });
});
