/**
 * An L station's trains. They come every few minutes and nobody rides "the
 * 5:12", so instead of a timetable: where each line goes from here, and how long
 * until its next few trains. A dot marks a wait counted from where the train
 * really is; the rest are the timetable's.
 */

import { useNavigate } from 'react-router-dom';
import { useNow } from '@/hooks/useNow';
import { trainPath } from '@/lib/links';
import { countdowns } from '@/lib/countdowns';
import type { BoardRow } from '@/types/transit';
import { RouteTile } from './RouteBadge';

export function LBoard({ rows, contextSearch }: { rows: BoardRow[]; contextSearch: string }) {
  const now = useNow();
  const navigate = useNavigate();
  return (
    <ul aria-label="Destination" className="-mx-2">
      {countdowns(rows, now).map(({ key, next, wait, then }) => (
        <li key={key}>
          <button
            type="button"
            onClick={() => navigate(trainPath(next.tripId, next.serviceDate, contextSearch), { viewTransition: true })}
            className="grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-2xl px-2 py-2.5 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <RouteTile route={next.route} />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-base font-semibold tracking-tight">{next.place}</span>
              <span className="truncate text-[13px] text-muted-foreground">{next.route.route_long_name}</span>
            </span>
            <span className="flex flex-col items-end gap-0.5 whitespace-nowrap tabular-nums">
              <span className="flex items-center gap-1.5 font-heading text-base font-semibold">
                {next.call.live && <span className="size-2 rounded-full bg-success" role="img" aria-label="Live" title="Live" />}
                {wait}
              </span>
              {then && <span className="text-[13px] text-muted-foreground">{then}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
