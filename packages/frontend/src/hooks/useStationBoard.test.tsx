import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { API_CONFIG } from '@/config';
import { server } from '@/test/mocks/server';
import { wireEvent, wireRoute, wireStop } from '@/test/mocks/handlers';
import { useStationBoard } from './useStationBoard';

it("shows one line's trains at once, out of every line's, while that line is asked about", async () => {
  const event = (id: string, line: string) => ({ ...wireEvent(id, '2026-12-23T18:00:00-06:00'), route: wireRoute(line, line) });
  server.use(
    http.get(`${API_CONFIG.origin}/v1/stops/:stop/departures`, async ({ request }) => {
      if (new URL(request.url).searchParams.has('route_id')) await delay('infinite');
      return HttpResponse.json({
        stop: wireStop('OTC', 'Ogilvie'),
        events: [event('N1', 'UP-N'), event('W1', 'UP-W')],
        alerts: [],
        realtime: { configured: true, available: true, fetched_at: null },
      });
    })
  );
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result, rerender } = renderHook(
    ({ routeId }: { routeId?: string }) => useStationBoard('OTC', { date: '2026-12-23', routeId }),
    { wrapper, initialProps: {} }
  );
  await waitFor(() => expect(result.current.rows).toHaveLength(2));
  const { updatedAt } = result.current;

  rerender({ routeId: 'UP-W' });
  expect(result.current.rows.map(({ tripId }) => tripId)).toEqual(['W1']);
  expect(result.current).toMatchObject({ isLoading: false, isFetching: true, updatedAt });
  expect(result.current.lines).toHaveLength(2);
});
