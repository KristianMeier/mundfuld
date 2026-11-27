import { MEAL_ORDER, type Meal } from '@mundfuld/shared';
import { da } from '@/i18n/da';
import { ChipGroup } from './ui';

const OPTIONS = MEAL_ORDER.map((m) => ({ value: m, label: da.diary.meals[m] }));

/** Chooses one of the four meals (radio pills, touch targets ≥ 44 + gap). */
export function MealChips({
  value,
  onChange,
  label,
}: {
  value: Meal;
  onChange: (m: Meal) => void;
  label: string;
}) {
  return <ChipGroup options={OPTIONS} value={value} onChange={onChange} label={label} />;
}
