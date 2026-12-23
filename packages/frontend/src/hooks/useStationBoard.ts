/**
 * A station's board: its trains, and the lines they're on.
 */

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { queries } from '@/lib/queries';
import { ApiError, getErrorMessage } from '@/shared/lib';
import type { Alert, BoardRow, Route } from '@/types/transit';

export interface UseStationBoardResult {
  rows: BoardRow[];
  alerts: Alert[];
  lines: Route[];
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: string | null;
  /** The answer was that there's no such station */
  notFound: boolean;
  /** Epoch ms of the last successful fetch */
  updatedAt: number;
  /** The last answer was fed by Metra's realtime */
  live: boolean;
  refetch: () => void;
}

export function useStationBoard(
  stopId: string,
  { date, routeId }: { date: string; routeId?: string }
): UseStationBoardResult {
  /** Every line's, for which lines there are */
  const all = useQuery(queries.board(stopId, date));
  const one = useQuery({ ...queries.board(stopId, date, routeId), enabled: !!routeId });
  const query = routeId ? one : all;
  // One line's trains are among every line's, so they're there while it's asked about by itself
  const from = query.data ? query : all;
  const rows = useMemo(() => {
    const known = from.data?.rows ?? [];
    return routeId ? known.filter(({ route }) => route.route_id === routeId) : known;
  }, [from.data, routeId]);
  const lines = useMemo(
    () => Array.from(new Map((all.data?.rows ?? []).map((row) => [row.route.route_id, row.route])).values()),
    [all.data]
  );
  return {
    rows,
    alerts: from.data?.alerts ?? [],
    lines,
    isLoading: query.isLoading && rows.length === 0,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error ? getErrorMessage(query.error) : null,
    notFound: query.error instanceof ApiError && query.error.code === 'stop-not-found',
    updatedAt: from.dataUpdatedAt,
    live: from.data?.realtimeAvailable ?? false,
    refetch: query.refetch,
  };
}
