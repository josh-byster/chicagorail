import { describe, expect, it } from 'vitest';
import { matchIn } from './highlight';

const marked = (name: string, query: string) => {
  const match = matchIn(name, query);
  return match && name.slice(...match);
};

describe('the part of a name that matches', () => {
  it('is what was typed, however it was capitalized', () => {
    expect(marked('Northbrook', 'north')).toBe('North');
    expect(matchIn('Chicago Union Station', 'UNION')).toEqual([8, 13]);
  });

  it('reads through punctuation, as the search does', () => {
    expect(marked('95th/Dan Ryan', '95th dan')).toBe('95th/Dan');
    expect(marked("O'Hare", 'o hare')).toBe("O'Hare");
    expect(marked('Belmont (Red/Brown/Purple)', 'red')).toBe('Red');
  });

  it('prefers the start of a word', () => {
    expect(matchIn('Western & Wester', 'e')).toEqual([1, 2]);
    expect(matchIn('Halsted St', 'st')).toEqual([8, 10]);
  });

  it('is nothing when another name matched, or nothing is typed', () => {
    expect(matchIn('Chicago OTC', 'ogilvie')).toBeNull();
    expect(matchIn('Aurora', ' ')).toBeNull();
  });
});
