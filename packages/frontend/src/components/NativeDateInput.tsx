/**
 * On touch screens, the system's own date picker in place of the web calendar:
 * an invisible date field laid over a date button, so a tap on the button opens
 * the iOS (or Android) picker. Its parent must be `relative`.
 */
import { calendarDate, dayOf } from '@/lib/serviceDay';
import { chicagoToday } from '@/lib/time';

export function NativeDateInput({
  selectedDate,
  onDateChange,
  label = 'Choose a date',
}: {
  selectedDate: Date;
  onDateChange: (date: Date) => void;
  label?: string;
}) {
  return (
    <input
      type="date"
      aria-label={label}
      min={chicagoToday()}
      value={dayOf(selectedDate)}
      // A cleared field ("Reset" in the iOS picker) keeps the day already chosen
      onChange={(event) => event.target.value && onDateChange(calendarDate(event.target.value))}
      // 16px stops iOS zooming in; invisible but still the thing a tap lands on
      className="absolute inset-0 size-full cursor-pointer appearance-none text-base opacity-0"
    />
  );
}
