/**
 * A station's board: its trains, and the lines they're on.
 */

import { queryOptions, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api, type BoardKind } from '@/lib/api';
import { queryKeys, getErrorMessage } from '@/shared/lib';
import { QUERY_CONFIG } from '@/config';
import type { BoardRow, Route } from '@/types/transit';

const boardQuery = (kind: BoardKind, stopId: string | null, date: string, routeId?: string) =>
  queryOptions({
    queryKey: queryKeys.boards.byStop(kind, stopId ?? '', { date, routeId }),
    queryFn: () => api.getBoard(kind, stopId!, { date, routeId }),
    enabled: !!stopId,
  });

/** The lines with a train at a station that day, whichever one is being shown */
export function useLinesAt(kind: BoardKind, stopId: string | null, date: string): Route[] {
  const { data } = useQuery({ ...boardQuery(kind, stopId, date), staleTime: QUERY_CONFIG.staleTime.stops });
  return useMemo(
    () => Array.from(new Map((data?.rows ?? []).map((row) => [row.route.route_id, row.route])).values()),
    [data]
  );
}

export interface UseStationBoardResult {
  rows: BoardRow[];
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
  kind: BoardKind,
  stopId: string,
  { date, routeId }: { date: string; routeId?: string }
): UseStationBoardResult {
  const query = useQuery({
    ...boardQuery(kind, stopId, date, routeId),
    refetchInterval: QUERY_CONFIG.refetchInterval.departures,
    staleTime: QUERY_CONFIG.staleTime.departures,
  });
  return {
    rows: query.data?.rows ?? [],
    lines: useLinesAt(kind, stopId, date),
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error ? getErrorMessage(query.error) : null,
    updatedAt: query.dataUpdatedAt,
    live: query.data?.realtimeAvailable ?? false,
    refetch: query.refetch,
  };
}
