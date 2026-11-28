/**
 * Time helpers. Metra runs on Chicago time, so times are shown in
 * America/Chicago whatever the visitor's own time zone is.
 */

export const AGENCY_TIME_ZONE = 'America/Chicago';

const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: AGENCY_TIME_ZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** "5:42 PM" in Chicago time */
export function formatTime(time: string): string {
  return clock.format(new Date(time));
}

/** "Now", "12 min", "1 hr 5 min" until the given time */
export function getRelativeTime(departureTime: string, now: Date = new Date()): string {
  const diffMin = Math.floor((new Date(departureTime).getTime() - now.getTime()) / 60000);
  if (diffMin < 1) return 'Now';
  if (diffMin < 60) return `${diffMin} min`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins === 0 ? `${hours} hr` : `${hours} hr ${mins} min`;
}

const calendarDate = new Intl.DateTimeFormat('en-CA', { timeZone: AGENCY_TIME_ZONE });

/** Today's date in Chicago, YYYY-MM-DD */
export function chicagoToday(now: Date = new Date()): string {
  return calendarDate.format(now);
}

/** YYYY-MM-DD shifted by whole days */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Midnight at the start of a Chicago calendar date, as an ISO string with its
 * offset. DST changes happen at 2 AM, so the offset one hour into the day is
 * the offset at midnight.
 */
export function chicagoMidnight(date: string): string {
  const probe = new Date(`${date}T06:00:00Z`);
  const offset =
    new Intl.DateTimeFormat('en-US', { timeZone: AGENCY_TIME_ZONE, timeZoneName: 'longOffset' })
      .formatToParts(probe)
      .find((part) => part.type === 'timeZoneName')
      ?.value.replace('GMT', '') || '+00:00';
  return `${date}T00:00:00${offset}`;
}
