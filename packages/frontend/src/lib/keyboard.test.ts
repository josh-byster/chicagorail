import { afterEach, describe, expect, it, vi } from 'vitest';
import { holdKeyboard } from './keyboard';

const proxies = () => document.querySelectorAll('input[aria-hidden="true"]');

describe('holdKeyboard', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('focuses a stand-in input during the tap, then hands focus to the real field', () => {
    holdKeyboard();
    expect(proxies()).toHaveLength(1);
    expect(document.activeElement).toBe(proxies()[0]);

    const field = document.createElement('input');
    document.body.appendChild(field);
    field.focus();

    expect(document.activeElement).toBe(field);
    expect(proxies()).toHaveLength(0);
  });

  it('removes the stand-in if no field takes focus', () => {
    vi.useFakeTimers();
    holdKeyboard(1000);
    expect(proxies()).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(proxies()).toHaveLength(0);
  });
});
