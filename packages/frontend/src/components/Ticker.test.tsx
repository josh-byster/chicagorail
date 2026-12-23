import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Ticker } from './Ticker';

const changed = (el: HTMLElement) => [...el.querySelectorAll('[data-changed="true"]')].map((s) => s.textContent).join('');

it('reads as plain text, and rolls only the characters that change', () => {
  const { container, rerender } = render(<Ticker>12 min</Ticker>);
  expect(container.textContent).toBe('12 min');
  expect(changed(container)).toBe('');
  rerender(<Ticker>11 min</Ticker>);
  expect(container.textContent).toBe('11 min');
  expect(changed(container)).toBe('1');
});

it('keeps the unit still when a figure loses a digit', () => {
  const { container, rerender } = render(<Ticker>10 min</Ticker>);
  rerender(<Ticker>9 min</Ticker>);
  expect(container.textContent).toBe('9 min');
  expect(changed(container)).toBe('9');
});

it('is read out whole, not letter by letter', () => {
  render(
    <button type="button">
      Lisle in <Ticker>11 min</Ticker>
    </button>
  );
  expect(screen.getByRole('button', { name: 'Lisle in 11 min' })).toBeTruthy();
});
