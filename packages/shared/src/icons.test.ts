import { describe, expect, it } from 'vitest';
import { ICONS, iconSvg } from './icons.js';

describe('icons', () => {
  it('has markup for every icon', () => {
    for (const [name, inner] of Object.entries(ICONS)) {
      expect(inner, name).toMatch(/^<(path|circle|rect|line|polyline|polygon|ellipse)/);
      expect(inner, name).not.toContain('<svg');
    }
  });

  it('wraps an icon in a decorative svg', () => {
    const svg = iconSvg('mic', 20);
    expect(svg).toContain('width="20"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain(ICONS.mic);
  });
});
