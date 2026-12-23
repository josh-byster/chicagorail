import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Refresh } from './StationBoard';

it('Refresh turns only when pressed, and to the end of a turn', () => {
  const onRefresh = vi.fn();
  const { container, rerender } = render(<Refresh onRefresh={onRefresh} isFetching />);
  const icon = container.querySelector('svg')!;
  // The board asking again by itself
  expect(icon).toHaveAttribute('data-turning', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(onRefresh).toHaveBeenCalledOnce();
  fireEvent.animationIteration(icon);
  expect(icon).toHaveAttribute('data-turning', 'true');
  rerender(<Refresh onRefresh={onRefresh} isFetching={false} />);
  expect(icon).toHaveAttribute('data-turning', 'true');
  fireEvent.animationIteration(icon);
  expect(icon).toHaveAttribute('data-turning', 'false');
});
