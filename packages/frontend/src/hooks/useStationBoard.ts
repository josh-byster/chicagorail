/**
 * A station's board: its trains, and the lines they're on.
 */

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { queries } from '@/lib/queries';
import { getErrorMessage } from '@/shared/lib';
import type { Alert, BoardRow, Route } from '@/types/transit';

/** The lines with a train at a station that day, whichever one is being shown */
function useLinesAt(stopId: string, date: string): Route[] {
  const { data } = useQuery(queries.board(stopId, date));
  return useMemo(
    () => Array.from(new Map((data?.rows ?? []).map((row) => [row.route.route_id, row.route])).values()),
    [data]
  );
}

export interface UseStationBoardResult {
  rows: BoardRow[];
  alerts: Alert[];
  lines: Route[];
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: string | null;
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
  const query = useQuery(queries.board(stopId, date, routeId));
  return {
    rows: query.data?.rows ?? [],
    alerts: query.data?.alerts ?? [],
    lines: useLinesAt(stopId, date),
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error ? getErrorMessage(query.error) : null,
    updatedAt: query.dataUpdatedAt,
    live: query.data?.realtimeAvailable ?? false,
    refetch: query.refetch,
  };
}
