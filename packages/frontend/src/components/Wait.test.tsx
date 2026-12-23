import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Wait } from './Wait';

it('keeps its figure as tall as the figure, whatever size it is given', () => {
  // A text size drops the line height set before it
  const { container } = render(<Wait className="text-[44px]">17 min</Wait>);
  expect(container.firstElementChild).toHaveClass('leading-none', 'text-[44px]');
});
