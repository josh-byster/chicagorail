import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { useAhead } from './useAhead';

function Button() {
  const ahead = useAhead();
  return <button {...ahead({ type: 'openTrain', tripId: 'T1', serviceDate: '2026-12-23' })}>Train</button>;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(api, 'getTripDetails').mockReturnValue(new Promise(() => {}));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/?from=CUS']}>
        <Button />
      </MemoryRouter>
    </QueryClientProvider>
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('asks for a train while the finger is still on it, once', () => {
  const button = screen.getByRole('button');
  fireEvent.pointerEnter(button);
  vi.advanceTimersByTime(60);
  expect(api.getTripDetails).toHaveBeenCalledWith('T1', '2026-12-23', expect.anything());
  fireEvent.pointerLeave(button);
  fireEvent.pointerEnter(button);
  vi.advanceTimersByTime(60);
  expect(api.getTripDetails).toHaveBeenCalledTimes(1);
});

it('asks for nothing when a pointer only passes, or a finger scrolls', () => {
  const button = screen.getByRole('button');
  fireEvent.pointerEnter(button);
  vi.advanceTimersByTime(30);
  fireEvent.pointerLeave(button);
  vi.advanceTimersByTime(500);
  expect(api.getTripDetails).not.toHaveBeenCalled();
});
