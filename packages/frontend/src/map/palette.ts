/** The colours of the map: calm ground, water and roads, and line colours that read on it, light or dark */

import { inkOn } from '@/lib/color';

export type MapTheme = 'light' | 'dark';

export const INK = { light: '#18181b', dark: '#f4f4f5' };
/** Also `--map-ground` in index.css, behind the map while it loads */
export const GROUND = { light: '#eceded', dark: '#1a1a1c' };

const channels = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
const mix = (color: string, toward: string, amount: number) => {
  const to = channels(toward);
  return `#${channels(color)
    .map((c, i) => Math.round(c + (to[i] - c) * amount).toString(16).padStart(2, '0'))
    .join('')}`;
};

/** How light a colour looks, 0 to 1, as WCAG has it */
export function luminance(color: string): number {
  const [r, g, b] = channels(color).map((c) => {
    const channel = c / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Mixed toward another colour only as far as it takes to stand out this much from the ground */
function untilItReads(color: string, toward: string, ground: string, least: number): string {
  let mixed = color;
  for (let amount = 0.05; amount <= 1 && contrast(mixed, ground) < least; amount += 0.05) mixed = mix(color, toward, amount);
  return mixed;
}

/**
 * A line's colour as the map draws it: its own, give or take what it needs to be seen. Yellow would
 * vanish into the light ground, so there it's a deeper yellow. On the dark ground full-strength
 * colours look lit up, so all are softened, and maroon, brown and navy lightened until they read.
 */
export function mapColor(color: string, theme: MapTheme): string {
  if (theme === 'light') return untilItReads(color, '#d39a00', GROUND.light, 1.3);
  return untilItReads(mix(color, '#cdcdcd', 0.14), '#f0e6e2', GROUND.dark, 3);
}

/** The same for a line's name, which has to be read rather than seen */
export const nameColor = (color: string, theme: MapTheme): string =>
  theme === 'light' ? untilItReads(color, '#000000', GROUND.light, 4.5) : untilItReads(mapColor(color, theme), '#ffffff', GROUND.dark, 5.5);

/** The train on a tile of this colour */
export const inkOnTile = (color: string) => inkOn(color.slice(1));
