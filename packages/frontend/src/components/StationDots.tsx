import { network } from '@/map/network';

/** The lines at a station, as dots in their colours */
export function StationDots({ stopId }: { stopId: string }) {
  return (
    <span className="flex shrink-0 gap-1" aria-hidden="true">
      {network.stationById.get(stopId)?.lines.map((id) => (
        <span key={id} className="size-2.5 rounded-full" style={{ background: network.lineById.get(id)?.color }} />
      ))}
    </span>
  );
}
