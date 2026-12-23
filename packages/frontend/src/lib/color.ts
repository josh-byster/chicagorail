/** Black or white, whichever reads better on a line's colour (rrggbb, no #) */
export function inkOn(hex: string): '#000000' | '#ffffff' {
  const [r, g, b] = [0, 2, 4].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  // Above this luminance, WCAG contrast is higher against black
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff';
}
