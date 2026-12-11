/**
 * Footer component
 *
 * Displays data attribution and last update time.
 */

import { useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import { cn } from '@/lib/utils';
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
  const { data: lastUpdated } = useQuery(queries.scheduleLoadedAt());

  const { pathname } = useLocation();
  return (
    // On desktop the home page is the map, with no page below it
    <footer className={cn('mt-auto', pathname === '/' && 'lg:hidden')} role="contentinfo">
      <div className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6">
        <div className="flex flex-col gap-1 border-t pt-5 text-xs text-muted-foreground sm:flex-row sm:justify-between">
          <p>
            Data from{' '}
            <a
              href="https://metra.com"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium underline underline-offset-4 hover:text-foreground"
            >
              Metra
            </a>
            {lastUpdated && (
              <>
                {' '}
                &middot; schedule <time dateTime={lastUpdated}>{formatLastUpdated(lastUpdated)}</time>
              </>
            )}
          </p>
          <p>Not affiliated with Metra or the RTA.</p>
        </div>
      </div>
    </footer>
  );
}
