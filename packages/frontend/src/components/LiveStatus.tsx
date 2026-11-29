import { useEffect, useState } from 'react';
import { formatAgo, secondsAgo } from '@/lib/trainInfo';

interface LiveStatusProps {
  /** Epoch ms of the last successful departures fetch */
  updatedAt: number;
  /** That answer was fed by Metra's realtime */
  live: boolean;
}

/**
 * Pulsing dot plus how long ago the board was refreshed.
 *
 * Only says "Live" when Metra's realtime feed is actually feeding us; with
 * the schedule alone it says so rather than implying live tracking.
 */
const STALE_AFTER_SECONDS = 120;

export function LiveStatus({ updatedAt, live }: LiveStatusProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  if (!updatedAt) return null;

  const isLive = live;

  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
      <span className="relative flex size-2">
        {isLive && (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:hidden" />
        )}
        <span
          className={`relative inline-flex size-2 rounded-full ${isLive ? 'bg-success' : 'bg-muted-foreground/50'}`}
        />
      </span>
      <span>
        {isLive ? 'Live' : 'Scheduled'}
        {/* Only worth saying when it has gone stale */}
        {secondsAgo(updatedAt, now) >= STALE_AFTER_SECONDS && (
          <> &middot; updated {formatAgo(secondsAgo(updatedAt, now))}</>
        )}
      </span>
    </div>
  );
}
