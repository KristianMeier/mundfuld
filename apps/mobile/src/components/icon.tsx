import { type IconName, iconSvg } from '@mundfuld/shared';
import { useMemo } from 'react';
import { SvgXml } from 'react-native-svg';

export type { IconName };

/**
 * A Lucide icon from packages/shared/src/icons.ts (DESIGN.md "Icons"): 24 grid, stroke 2
 * (1.75 at ≥ 24). Always decorative – the button or row around it carries the label.
 * `filled` fills the shape too (a chosen favourite star).
 */
export function Icon({
  name,
  size = 20,
  color,
  strokeWidth,
  filled,
}: {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
  filled?: boolean;
}) {
  const stroke = strokeWidth ?? (size >= 24 ? 1.75 : 2);
  const xml = useMemo(() => {
    // react-native-svg does not know the HTML-only aria/focusable attributes.
    const svg = iconSvg(name, size, color, stroke).replace(/ (aria-hidden|focusable)="[^"]*"/g, '');
    return filled ? svg.replace('fill="none"', `fill="${color}"`) : svg;
  }, [name, size, color, stroke, filled]);
  return (
    <SvgXml
      xml={xml}
      width={size}
      height={size}
    />
  );
}

/** The Mundfuld mark (docs/brand/mark.svg): a speech bubble with a bite out of it. */
const MARK =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><mask id="bite"><rect width="100" height="100" fill="#fff"/><circle cx="83.3" cy="34.2" r="10.8" fill="#000"/><circle cx="87.5" cy="47.5" r="11.7" fill="#000"/></mask></defs><g fill="COLOR" mask="url(#bite)"><circle cx="48.3" cy="47.5" r="40.8"/><path d="M62 80.5 L89.2 92.5 L81.8 70.5 Z" stroke="COLOR" stroke-width="2" stroke-linejoin="round"/></g></svg>';

export function Mark({ size, color }: { size: number; color: string }) {
  const xml = useMemo(() => MARK.split('COLOR').join(color), [color]);
  return (
    <SvgXml
      xml={xml}
      width={size}
      height={size}
    />
  );
}
