import { expect, it } from 'vitest';
import { cta } from './cta';
import { network } from './network';
import { contrast, GROUND, mapColor, nameColor } from './palette';

const colors = [...network.lines, ...cta.lines].map(({ color }) => color);

it('keeps every line visible, and its name readable, on either ground', () => {
  for (const theme of ['light', 'dark'] as const) {
    for (const color of colors) {
      expect(contrast(mapColor(color, theme), GROUND[theme])).toBeGreaterThanOrEqual(theme === 'light' ? 1.3 : 3);
      expect(contrast(nameColor(color, theme), GROUND[theme])).toBeGreaterThanOrEqual(4.5);
    }
  }
});

it('leaves colours that already read on the light ground as they are', () => {
  expect(mapColor('#29C233', 'light')).toBe('#29C233');
  expect(mapColor('#FFE600', 'light')).not.toBe('#FFE600');
});

it('keeps lines apart from each other', () => {
  for (const theme of ['light', 'dark'] as const) {
    const drawn = network.lines.map(({ color }) => mapColor(color, theme));
    expect(new Set(drawn).size).toBe(network.lines.length);
  }
});
