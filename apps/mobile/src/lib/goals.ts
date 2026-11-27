import {
  KCAL_TARGET_MAX,
  KCAL_TARGET_MIN,
  PROTEIN_TARGET_MAX,
  PROTEIN_TARGET_MIN,
} from '@mundfuld/shared';
import type { da } from '@/i18n/da';
import { parseDaNumber } from './amount';

/** Validation for the goals screen (same rules and texts as apps/web goals.ts). */

export type KcalError = keyof typeof da.goals.errors | null;

/** '' → null (no target), whole number → number, anything else → undefined (invalid). */
export function optionalInt(text: string): number | null | undefined {
  const t = text.trim().replace(/\./g, '');
  if (t === '') return null;
  const n = parseDaNumber(t);
  return n !== null && Number.isInteger(n) ? n : undefined;
}

export function kcalError(v: number | null | undefined): KcalError {
  if (v === undefined) return 'kcalInvalid';
  if (v === null) return null;
  if (v < KCAL_TARGET_MIN) return 'kcalLow';
  if (v > KCAL_TARGET_MAX) return 'kcalHigh';
  return null;
}

export function proteinInvalid(v: number | null | undefined): boolean {
  return v === undefined || (v !== null && (v < PROTEIN_TARGET_MIN || v > PROTEIN_TARGET_MAX));
}
