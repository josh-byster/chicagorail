import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import type { Stop } from '@/types/transit';

/** One station (null until it's known which) */
export function useStop(stopId: string | null): { data: Stop | null } {
  const { data } = useQuery(queries.station(stopId ?? ''));
  return { data: data ?? null };
}
