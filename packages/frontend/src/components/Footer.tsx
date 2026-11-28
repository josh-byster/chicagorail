/**
 * Footer component
 *
 * Displays data attribution and last update time.
 */

import { useSystemInfo } from '@/hooks/useSystemInfo';
import { AGENCY_TIME_ZONE } from '@/lib/time';

function formatLastUpdated(isoString: string): string {
  return new Date(isoString).toLocaleString('en-US', {
    timeZone: AGENCY_TIME_ZONE,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

export function Footer() {
  const {
    data: { lastUpdated, realtime },
    error,
  } = useSystemInfo();

  const isLive = realtime.enabled && realtime.lastUpdated !== null;

  return (
    <footer className="mt-auto" role="contentinfo">
      <div className="mx-auto w-full max-w-2xl px-4 pb-10 sm:px-6">
        <div className="flex flex-col gap-1 border-t pt-5 text-xs leading-relaxed text-muted-foreground">
          <p>
            Metra GTFS schedule
            {error ? (
              <span> &middot; update time unavailable</span>
            ) : lastUpdated ? (
              <span>
                {' '}
                &middot; updated{' '}
                <time dateTime={lastUpdated}>{formatLastUpdated(lastUpdated)}</time>
              </span>
            ) : null}
          </p>
          <p>
            {isLive
              ? 'Live estimates from Metra’s realtime feed, where it reports one; scheduled times otherwise. Always verify with '
              : 'Times are scheduled, not live — always verify with '}
            <a
              href="https://metra.com"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium underline underline-offset-4 hover:text-foreground"
            >
              Metra
            </a>
            .
          </p>
          <p>Not affiliated with Metra or the Regional Transportation Authority.</p>
        </div>
      </div>
    </footer>
  );
}
