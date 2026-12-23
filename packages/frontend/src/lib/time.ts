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

/** "5:42", where what's around it already says which half of the day */
export function formatClock(time: string): string {
  return formatTime(time).replace(/\s?[AP]M$/i, '');
}

/** "38 min" / "1 hr 12 min" */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

export function secondsAgo(timestamp: number, now: number = Date.now()): number {
  return Math.max(0, Math.round((now - timestamp) / 1000));
}

/** "12s ago" / "3m ago" / "2h ago" */
export function formatAgo(seconds: number): string {
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  return `${Math.floor(seconds / 3600)}h ago`;
}

/** "Now" / "in 4 min" / "in 1 hr 5 min" until the given time */
export function relativeDeparture(time: string, now: number = Date.now()): string {
  const minutes = Math.floor((Date.parse(time) - now) / 60000);
  return minutes < 1 ? 'Now' : `in ${formatDuration(minutes)}`;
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

