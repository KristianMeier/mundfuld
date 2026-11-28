import { type DiaryDay, kcalBudget } from '@mundfuld/shared';
import { da } from '@/i18n/da';
import { formatDa } from './format';

const p = da.diaryExtra.plate;

/** One VoiceOver sentence for the whole plate (it is one accessibility element). */
export function plateSummary(day: DiaryDay, burned = 0): string {
  const target = kcalBudget(day.targets.kcal, burned);
  const eaten = day.totals.kcal;
  const diff = target !== null ? target - eaten : null;
  return p.summary({
    eaten: formatDa(eaten, 0),
    target: target !== null ? formatDa(target, 0) : null,
    left: diff !== null && diff >= 0 ? formatDa(diff, 0) : null,
    over: diff !== null && diff < 0 ? formatDa(-diff, 0) : null,
    protein: formatDa(day.totals.protein),
    proteinTarget: day.targets.protein !== null ? formatDa(day.targets.protein, 0) : null,
    carbs: formatDa(day.totals.carbs),
    fat: formatDa(day.totals.fat),
  });
}

export type DetailRow = { label: string; value: string };

/**
 * The plate's detail sheet: each number eaten against its goal where the user has one
 * (kcal and protein; carbs and fat never have goals – Mundfuld invents none).
 */
export function plateDetailRows(day: DiaryDay, burned = 0): { energy: DetailRow[]; macros: DetailRow[] } {
  const goal = day.targets.kcal;
  const target = kcalBudget(goal, burned);
  const eaten = day.totals.kcal;
  const kcal = da.units.kcal;
  const g = da.units.g;
  const energy: DetailRow[] = [
    {
      label: p.kcal,
      value:
        target !== null
          ? p.eatenOf(formatDa(eaten, 0), formatDa(target, 0), kcal)
          : p.eatenOnly(formatDa(eaten, 0), kcal),
    },
  ];
  if (burned > 0) energy.push({ label: p.burned, value: `${formatDa(burned, 0)} ${kcal}` });
  if (target !== null) {
    const diff = target - eaten;
    energy.push({
      label: da.diary.targetLabel,
      value:
        diff >= 0 ? p.left(formatDa(diff, 0)) : p.over(formatDa(-diff, 0)),
    });
  } else {
    energy.push({ label: da.diary.targetLabel, value: p.noGoal });
  }
  const proteinGoal = day.targets.protein;
  const macros: DetailRow[] = [
    {
      label: da.diary.protein,
      value:
        proteinGoal !== null
          ? p.eatenOf(formatDa(day.totals.protein), formatDa(proteinGoal, 0), g)
          : p.eatenOnly(formatDa(day.totals.protein), g),
    },
    { label: da.diary.carbs, value: p.eatenOnly(formatDa(day.totals.carbs), g) },
    { label: da.diary.fat, value: p.eatenOnly(formatDa(day.totals.fat), g) },
  ];
  return { energy, macros };
}
