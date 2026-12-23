/** Lists of a day's trains run past midnight; this says where the date turns */

import { calendarDate } from './serviceDay';
import { chicagoToday } from './time';

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' });

/** "Saturday" when a train is on a later Chicago date than the one before it, else null */
export function dayBreak(previous: string | undefined, time: string): string | null {
  if (!previous) return null;
  const day = chicagoToday(new Date(time));
  return day > chicagoToday(new Date(previous)) ? weekday.format(calendarDate(day)) : null;
}
