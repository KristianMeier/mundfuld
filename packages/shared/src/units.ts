/**
 * Household-unit presentation shared by web and app.
 *
 * Claude says "2 skiver" for leverpostej when it means "on 2 slices of bread" (SPEC.md 9.2:
 * "pålæg på en skive 15–20 g"). "2 skiver ≈ 35 g" reads like slices of leverpostej, so toppings
 * are shown as "pålæg til 2 skiver ≈ 35 g". The grams are unchanged – this is wording only.
 */

/**
 * FCDB food groups (foods.category) whose 'skive' means bread slices covered with it.
 * Cheese and fish keep plain "skiver" (a slice of cheese is a slice). OFF foods have no
 * category and keep plain "skiver" too.
 */
export const TOPPING_CATEGORIES: ReadonlySet<string> = new Set([
  'Pålægsvarer',
  'Pålægssalater',
  'Smør',
  'Margariner',
  'Marmelade, gele o.l.',
  'Honning',
  'Nøddeprodukter',
  'Mayonnaise, remoulade o.l.',
  'Plantebaseret mayonnaise, remoulade og saucer',
  'Smelteost',
]);

/** True when "N skiver" of this food means toppings for N slices of bread. */
export function isToppingSlice(
  unit: string | null | undefined,
  category: string | null | undefined,
): boolean {
  return unit === 'skive' && !!category && TOPPING_CATEGORIES.has(category);
}
