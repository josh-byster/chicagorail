import { describe, expect, it } from 'vitest';
import { NavigationType } from 'react-router-dom';
import { wayOf } from './useScreenMotion';

describe('the way a screen comes in', () => {
  it('goes deeper for a link or a pick', () => {
    expect(wayOf(NavigationType.Push, null, 0, 1)).toBe('forward');
    expect(wayOf(NavigationType.Push, { back: false }, 0, 1)).toBe('forward');
  });

  it('goes back for the page’s own Back button, which adds to the history', () => {
    expect(wayOf(NavigationType.Push, { back: true }, 1, 2)).toBe('back');
  });

  it('follows the browser’s Back and Forward, whatever got to that page before', () => {
    expect(wayOf(NavigationType.Pop, null, 2, 1)).toBe('back');
    expect(wayOf(NavigationType.Pop, { back: true }, 1, 2)).toBe('forward');
  });
});
