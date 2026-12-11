/**
 * The service day: which of Metra's days is being shown, as YYYY-MM-DD.
 *
 * "Today" is always Chicago's, whatever the visitor's own time zone. A `Date`
 * appears only to talk to the calendar widget, as local midnight of that day.
 */

import { format } from 'date-fns';
import { APP_CONFIG } from '@/config';
import { AGENCY_TIME_ZONE, addDays, chicagoMidnight, chicagoToday } from './time';

/** The day as the calendar widget's `Date` */
export function calendarDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** The day picked in the calendar widget */
export const dayOf = (date: Date): string => format(date, APP_CONFIG.dateFormats.url);

/** The day a URL asks for; today when it doesn't say or isn't a real date */
export function dayFrom(param: string | null): string {
  return param && /^\d{4}-\d{2}-\d{2}$/.test(param) && dayOf(calendarDate(param)) === param ? param : chicagoToday();
}

export const isToday = (day: string) => day === chicagoToday();
export const isTomorrow = (day: string) => day === tomorrow();
export const tomorrow = () => addDays(chicagoToday(), 1);

/** "Today" / "Tomorrow" / "Tuesday, September 8" */
export function dayLabel(day: string): string {
  if (isToday(day)) return 'Today';
  if (isTomorrow(day)) return 'Tomorrow';
  return format(calendarDate(day), APP_CONFIG.dateFormats.display);
}

/** The hour in Chicago, 0 to 23 */
export const chicagoHour = (now: Date = new Date()): number =>
  Number(
    new Intl.DateTimeFormat('en-US', { timeZone: AGENCY_TIME_ZONE, hour: 'numeric', hourCycle: 'h23' }).format(now)
  );

/**
 * The window to ask the API for: from now (today) or midnight Chicago time
 * (other days) until 4 AM the next morning, which covers the day's
 * after-midnight trains without reaching into the next day's service.
 */
export function windowFor(day: string = chicagoToday()): { after?: string; before: string } {
  const before = chicagoMidnight(addDays(day, 1)).replace('T00:00:00', 'T04:00:00');
  return isToday(day) ? { before } : { after: chicagoMidnight(day), before };
}

/** Keeps the day's service (and last night's trains still to come) */
export const inService =
  (day: string = chicagoToday()) =>
  (item: { service_date: string }) =>
    item.service_date <= day;
