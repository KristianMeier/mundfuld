import type { Meal } from '@mundfuld/shared';
import { MealChips } from '@/components/meal-chips';
import { da } from '@/i18n/da';

export function MealPicker({ value, onChange }: { value: Meal; onChange: (m: Meal) => void }) {
  return <MealChips value={value} onChange={onChange} label={da.review.meal} />;
}
