/**
 * The month to pick a day from. It's a tenth of the site's code and few open it, so it comes once the
 * page is up, before anyone could.
 */

import { lazy, Suspense } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { loadCalendar } from '@/hooks/useCalendarReady';

const Calendar = lazy(loadCalendar);

interface DayCalendarProps {
  selected: Date;
  /** The first day there is to pick */
  first: Date;
  dropdown?: boolean;
  onSelect: (day: Date | undefined) => void;
}

export function DayCalendar({ selected, first, dropdown, onSelect }: DayCalendarProps) {
  return (
    <ErrorBoundary fallback={<p className="p-4 text-sm">The calendar couldn’t be loaded. Reload the page to try again.</p>}>
      {/* As big as a month of five weeks */}
      <Suspense fallback={<div className="h-[285px] w-[248px] pointer-coarse:h-[327px] pointer-coarse:w-[290px]" />}>
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          captionLayout={dropdown ? 'dropdown' : 'label'}
          startMonth={first}
          disabled={{ before: first }}
          onSelect={onSelect}
        />
      </Suspense>
    </ErrorBoundary>
  );
}
