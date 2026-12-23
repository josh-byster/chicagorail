import { useEffect } from 'react';

export const loadCalendar = () => import('@/components/ui/calendar').then(({ Calendar }) => ({ default: Calendar }));

/** Fetches the calendar's code in the background, for when it's opened */
export function useCalendarReady(): void {
  useEffect(() => {
    const later = setTimeout(() => loadCalendar().catch(() => {}), 3_000);
    return () => clearTimeout(later);
  }, []);
}
