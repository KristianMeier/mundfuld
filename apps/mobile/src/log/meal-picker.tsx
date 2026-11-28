import { MEAL_ORDER, type Meal } from '@mundfuld/shared';
import { MenuPicker } from '@/components/menu-picker';
import { da } from '@/i18n/da';

const OPTIONS = MEAL_ORDER.map((m) => ({ value: m, label: da.diary.meals[m] }));

/** The meal as a native menu button ("Frokost ⌃⌄") next to "Gem i dagbogen". */
export function MealPicker({
  value,
  onChange,
  label = da.review.meal,
  disabled,
}: {
  value: Meal;
  onChange: (m: Meal) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <MenuPicker
      options={OPTIONS}
      value={value}
      onChange={onChange}
      label={label}
      disabled={disabled}
      testID="meal-menu"
    />
  );
}
