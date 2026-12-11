import { useNow } from '@/hooks/useNow';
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
    <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
      <span className="relative flex size-2">
        {live && (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:hidden" />
        )}
        <span
          className={`relative inline-flex size-2 rounded-full ${live ? 'bg-success' : 'bg-muted-foreground/50'}`}
        />
      </span>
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
