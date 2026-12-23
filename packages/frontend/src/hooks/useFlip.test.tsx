import { render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useFlip } from './useFlip';

const List = ({ rows }: { rows: string[] }) => (
  <div className="screen">
    <ul ref={useFlip<HTMLUListElement>()}>
      {rows.map((row) => (
        <li key={row} data-flip={row} />
      ))}
    </ul>
  </div>
);

const animate = vi.fn();
let sliding = false;
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  Object.assign(Element.prototype, { animate, getAnimations: () => (sliding ? [{}] : []) });
});
afterEach(() => {
  animate.mockClear();
  sliding = false;
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'animate');
  Reflect.deleteProperty(Element.prototype, 'getAnimations');
});

it('brings rows in one after another', () => {
  render(<List rows={['a', 'b']} />);
  expect(animate).toHaveBeenCalledTimes(2);
});

it('leaves rows to come in with a screen that is sliding, then moves them as usual', () => {
  sliding = true;
  const { rerender } = render(<List rows={['a', 'b']} />);
  expect(animate).not.toHaveBeenCalled();
  rerender(<List rows={['a', 'b', 'c']} />);
  expect(animate).toHaveBeenCalledTimes(1);
});
