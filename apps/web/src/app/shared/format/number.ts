import { Pipe, type PipeTransform } from '@angular/core';

const formatters = new Map<number, Intl.NumberFormat>();

/** Danish number formatting: 1.234 and 12,5 (SPEC.md F3). */
export function formatDa(value: number, maxDecimals = 0): string {
  let f = formatters.get(maxDecimals);
  if (!f) {
    f = new Intl.NumberFormat('da-DK', { maximumFractionDigits: maxDecimals });
    formatters.set(maxDecimals, f);
  }
  return f.format(value);
}

/**
 * Grams of a nutrient (protein, salt …): one decimal, but two below 1 g so small amounts are
 * not rounded away ("Salt 0,15 g", not "0,2 g").
 */
export function formatNutrientGrams(value: number): string {
  return formatDa(value, Math.abs(value) < 1 ? 2 : 1);
}

/** Parses user input that may use a Danish decimal comma ("82,5"). Returns null if invalid. */
export function parseDaNumber(input: string | number | null | undefined): number | null {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  if (input === null || input === undefined) return null;
  const t = input.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/** `{{ value | nutrientGrams }}` = formatNutrientGrams, or '–' when missing. */
@Pipe({ name: 'nutrientGrams' })
export class NutrientGramsPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return value === null || value === undefined ? '–' : formatNutrientGrams(value);
  }
}

@Pipe({ name: 'daNumber' })
export class DaNumberPipe implements PipeTransform {
  transform(value: number | null | undefined, maxDecimals = 0): string {
    return value === null || value === undefined ? '–' : formatDa(value, maxDecimals);
  }
}
