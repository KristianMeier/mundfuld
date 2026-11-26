import * as z from 'zod/mini';
import { FoodDetail } from './diary.js';

/** GS1 mod-10 check: weights 3,1,3,1… from the digit left of the check digit. */
function gs1CheckDigitOk(digits: string): boolean {
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const d = body.charCodeAt(body.length - 1 - i) - 48;
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
}

/** UPC-E (8 digits incl. number system and check digit) → UPC-A (12 digits). */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const ns = code[0]!;
  const d = code.slice(1, 7);
  const check = code[7]!;
  const last = d[5]!;
  let body: string;
  if (last <= '2') body = `${d.slice(0, 2)}${last}0000${d.slice(2, 5)}`;
  else if (last === '3') body = `${d.slice(0, 3)}00000${d.slice(3, 5)}`;
  else if (last === '4') body = `${d.slice(0, 4)}00000${d[4]}`;
  else body = `${d.slice(0, 5)}0000${last}`;
  return `${ns}${body}${check}`;
}

/**
 * Validates an EAN-13, EAN-8, UPC-A or UPC-E code (incl. check digit) and returns the form
 * Open Food Facts stores it under: EAN-13 and EAN-8 unchanged, UPC-A with a leading 0 (13
 * digits), UPC-E expanded to UPC-A first. An 8-digit code that is a valid EAN-8 is read as
 * EAN-8 (common on Danish products), otherwise as UPC-E. Returns null when invalid.
 */
export function normalizeBarcode(input: string): string | null {
  const code = input.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(code)) return null;
  switch (code.length) {
    case 13:
      return gs1CheckDigitOk(code) ? code : null;
    case 12:
      return gs1CheckDigitOk(code) ? `0${code}` : null;
    case 8: {
      if (gs1CheckDigitOk(code)) return code;
      const upcA = expandUpcE(code);
      return upcA && gs1CheckDigitOk(upcA) ? `0${upcA}` : null;
    }
    default:
      return null;
  }
}

/** GET /api/foods/barcode/:ean – a product from Open Food Facts (cached in foods). */
export const BarcodeProduct = z.object({
  barcode: z.string(),
  /** Pack size as written on OFF, e.g. "450 g" (free text, may be missing). */
  quantity: z.nullable(z.string()),
  /** false = kcal, protein, carbs or fat missing: shown, but cannot be logged. */
  complete: z.boolean(),
  food: FoodDetail,
});
export type BarcodeProduct = z.infer<typeof BarcodeProduct>;

/** Query string for GET /api/foods/search/off (button-triggered only, never live). */
export const OffSearchQuery = z.object({
  q: z.string().check(z.trim(), z.minLength(2), z.maxLength(100)),
});
