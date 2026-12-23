/**
 * Text whose changed characters roll into place, for countdowns and times:
 * "12 min" to "11 min" moves only the 2. Still on first sight. Screen
 * readers get it whole: each character is its own box, so they'd spell it out.
 */

import { useState } from 'react';

export function Ticker({ children, className }: { children: string; className?: string }) {
  // How many times each place has changed, counted from the right so "10" to "9" keeps the unit still
  const [{ text, turns }, setShown] = useState({ text: children, turns: [] as number[] });
  if (text !== children) {
    setShown({
      text: children,
      turns: [...children].map((char, i) => {
        const place = children.length - 1 - i;
        const was = text[text.length - 1 - place];
        return (turns[place] ?? 0) + (was === char ? 0 : 1);
      }).reverse(),
    });
  }
  return (
    <span role="img" aria-label={children} className={className}>
      {[...children].map((char, i) => {
        const place = children.length - 1 - i;
        const turn = turns[place] ?? 0;
        return char === ' ' ? (
          ' '
        ) : (
          <span key={`${place}-${turn}`} className="tick" data-changed={turn > 0}>
            {char}
          </span>
        );
      })}
    </span>
  );
}
