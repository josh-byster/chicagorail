/** The small print under the start page and Saved: where times come from, and how fresh the schedule is */

import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import { AGENCY_TIME_ZONE } from '@/lib/time';

const loaded = new Intl.DateTimeFormat('en-US', {
  timeZone: AGENCY_TIME_ZONE,
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

export function Footer() {
  const { data: loadedAt } = useQuery(queries.scheduleLoadedAt());
  return (
    <p className="mx-auto mt-auto w-full max-w-xl px-5 pt-3 pb-5 text-xs leading-relaxed text-muted-foreground">
      Times come from Metra’s and CTA’s GTFS feeds and CTA’s Train Tracker, and can change. Not affiliated with Metra or
      CTA.
      {loadedAt && (
        <>
          {' '}
          Schedule loaded <time dateTime={loadedAt}>{loaded.format(new Date(loadedAt))}</time>.
        </>
      )}
    </p>
  );
}
