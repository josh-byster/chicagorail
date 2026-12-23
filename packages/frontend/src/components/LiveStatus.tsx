import { useNow } from '@/hooks/useNow';
import { cn } from '@/lib/utils';
import { formatAgo, secondsAgo } from '@/lib/time';

interface LiveStatusProps {
  /** Epoch ms of the last successful departures fetch */
  updatedAt: number;
  /** That answer was fed by Metra's realtime */
  live: boolean;
  /** Say nothing unless the answer has gone stale */
  onlyWhenStale?: boolean;
}

/**
 * Pulsing dot plus how long ago the board was refreshed.
 *
 * Only says "Live" when Metra's realtime feed is actually feeding us; with
 * the schedule alone it says so rather than implying live tracking.
 */
const STALE_AFTER_SECONDS = 120;

export function LiveStatus({ updatedAt, live, onlyWhenStale = false }: LiveStatusProps) {
  const now = useNow(5000);

  const age = secondsAgo(updatedAt, now);
  const stale = age >= STALE_AFTER_SECONDS;

  if (!updatedAt || (onlyWhenStale && !stale)) return null;

  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground tabular-nums">
      <span
        className={cn('size-2 rounded-full', live ? 'animate-livepulse bg-success' : 'bg-muted-foreground/50')}
        aria-hidden="true"
      />
      <span>
        {live ? 'Live' : 'Scheduled'}
        {/* Only worth saying when it has gone stale */}
        {stale && (
          <> &middot; updated {formatAgo(age)}</>
        )}
      </span>
    </div>
  );
}
