/**
 * The pieces of the search pane: the From / To fields, the date chooser, and a
 * row for a running train.
 */

import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpDown, CalendarDays, ChevronDown, CircleDot, MapPin, X } from 'lucide-react';
import { format } from 'date-fns';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RouteBadge } from '@/components/RouteBadge';
import { SegmentThumb } from '@/components/SegmentThumb';
import { NativeDateInput } from '@/components/NativeDateInput';
import { useTouchScreen } from '@/hooks/useTouchScreen';
import { StationDots } from '@/components/StationDots';
import { useStationPicker, type StationField } from '@/hooks/useStationPicker';
import { APP_CONFIG } from '@/config';
import { cn } from '@/lib/utils';
import { numberOf } from '@/lib/vehicles';
import { calendarDate, tomorrow } from '@/lib/serviceDay';
import { chicagoToday, formatClock, relativeDeparture } from '@/lib/time';
import { delayLabel, expected, expectedMs } from '@/lib/liveTime';
import { journeyFraction } from '@/lib/trainInfo';
import type { RunningTrain, Stop } from '@/types/transit';

interface TripFieldsProps {
  fromStop: Stop | null;
  toStop: Stop | null;
  onClearFrom?: () => void;
  onClearTo?: () => void;
  onSwap?: () => void;
  /** Edit a field in place; without it the ⌘K station search opens */
  onEdit?: (field: StationField) => void;
}

/** From and To, each opening the station search, with a swap between them */
export function TripFields({ fromStop, toStop, onClearFrom, onClearTo, onSwap, onEdit }: TripFieldsProps) {
  const picker = useStationPicker();
  const openPicker = onEdit ?? picker;
  const canSwap = !!fromStop && !!toStop;
  const fields = useRef<HTMLDivElement>(null);
  const from = fromStop?.stop_id;
  const to = toStop?.stop_id;
  const previous = useRef({ from, to });
  useLayoutEffect(() => {
    const reversed = from && to && from !== to && previous.current.from === to && previous.current.to === from;
    previous.current = { from, to };
    if (!reversed || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const labels = fields.current?.querySelectorAll('[data-station-name]');
    const animations = Array.from(labels ?? [], (label, i) => label.animate(
      [{ transform: `translateY(${i === 0 ? 10 : -10}px)` }, { transform: 'translateY(0)' }],
      { duration: 200, easing: 'cubic-bezier(.2,.8,.25,1)' }
    ));
    return () => animations.forEach(animation => animation.cancel());
  }, [from, to]);
  return (
    <div ref={fields} className="@container relative flex flex-col gap-2.5">
      <StationField
        label="From"
        icon={<CircleDot className="size-4 shrink-0" />}
        stop={fromStop}
        placeholder={onClearFrom ? 'Choose a station' : 'Choose station'}
        onOpen={() => openPicker('from')}
        onClear={onClearFrom}
        clearLabel="Clear origin"
        trailing={fromStop && <span className="hidden @sm:block"><StationDots stopId={fromStop.stop_id} /></span>}
      />
      <StationField
        label="To"
        icon={<MapPin className="size-4 shrink-0" />}
        stop={toStop}
        placeholder={fromStop ? 'Anywhere' : 'Choose station'}
        onOpen={() => openPicker('to')}
        onClear={onClearTo}
        clearLabel="Clear destination"
      />
      <button
        disabled={!canSwap || !onSwap}
        type="button"
        onClick={onSwap}
        aria-label="Swap origin and destination"
        className="ticket-swap absolute top-1/2 right-10 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border bg-card hover:enabled:bg-accent disabled:text-muted-foreground"
      >
        <ArrowUpDown className="size-4" />
      </button>
    </div>
  );
}

interface DateChooserProps {
  selectedDate: Date;
  isToday: boolean;
  isTomorrow: boolean;
  onDateChange: (date: Date | undefined) => void;
}

/** Today / Tomorrow / a date from the calendar */
export function DateChooser({ selectedDate, isToday, isTomorrow, onDateChange }: DateChooserProps) {
  return (
    <div role="group" aria-label="Date" className="relative flex h-12 items-center rounded-lg border bg-card p-1">
      <SegmentThumb className="rounded-md bg-primary" />
      <Segment active={isToday} onClick={() => onDateChange(calendarDate(chicagoToday()))}>
        Today
      </Segment>
      <Segment
        active={isTomorrow}
        onClick={() => onDateChange(calendarDate(tomorrow()))}
      >
        Tomorrow
      </Segment>
      <DateSegment selectedDate={selectedDate} isPreset={isToday || isTomorrow} onDateChange={onDateChange} />
    </div>
  );
}

interface StationFieldProps {
  label: string;
  icon: React.ReactNode;
  stop: Stop | null;
  placeholder: string;
  onOpen: () => void;
  onClear?: () => void;
  clearLabel: string;
  trailing?: React.ReactNode;
}

/** Looks like an input; opens the station search. */
function StationField({ label, icon, stop, placeholder, onOpen, onClear, clearLabel, trailing }: StationFieldProps) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          'flex h-[54px] w-full items-center gap-2.5 rounded-lg border border-input bg-card pl-3 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring sm:pl-4',
          stop ? 'pr-12' : 'pr-4'
        )}
      >
        {icon}
        <span className={cn('font-medium', stop && '@max-[330px]:sr-only')}>{label}</span>
        <span
          className={cn('min-w-0 flex-1 truncate', stop ? 'font-medium' : 'text-muted-foreground')}
          data-station-name
          title={stop?.stop_name}
        >
          {stop?.stop_name ?? placeholder}
        </span>
        {trailing}
        {!stop && <ChevronDown className="size-4 shrink-0 text-muted-foreground" />}
      </button>
      {stop && onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label={clearLabel}
          className="absolute top-1/2 right-2.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

function Segment({ active, className, ...props }: React.ComponentProps<'button'> & { active: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        'relative inline-flex h-full flex-1 items-center justify-center gap-1 rounded-md px-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        active
          ? 'text-primary-foreground'
          : 'text-muted-foreground hover:text-foreground',
        className
      )}
      {...props}
    />
  );
}

interface DateSegmentProps {
  selectedDate: Date;
  isPreset: boolean;
  onDateChange: (date: Date | undefined) => void;
}

function DateSegment({ selectedDate, isPreset, onDateChange }: DateSegmentProps) {
  const [open, setOpen] = useState(false);
  const touch = useTouchScreen();
  const label = (
    <>
      <CalendarDays className="size-3.5" />
      {isPreset ? 'Date' : format(selectedDate, APP_CONFIG.dateFormats.datePicker)}
    </>
  );

  if (touch) {
    return (
      <span className="relative flex h-full flex-1">
        <Segment active={!isPreset} tabIndex={-1} aria-hidden>
          {label}
        </Segment>
        <NativeDateInput selectedDate={selectedDate} onDateChange={onDateChange} />
      </span>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Segment active={!isPreset}>{label}</Segment>
      </PopoverTrigger>
      <PopoverContent className="w-auto overflow-hidden p-0" align="start">
        <Calendar
          mode="single"
          selected={selectedDate}
          captionLayout="dropdown"
          disabled={{ before: calendarDate(chicagoToday()) }}
          startMonth={calendarDate(chicagoToday())}
          onSelect={(date) => {
            onDateChange(date);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** A running train: its line, number, destination, next stop and how it's running */
export function TrainRow({ v, active, onSelect }: { v: RunningTrain; active: boolean; onSelect: (v: RunningTrain) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(v)}
      className={cn(
        'flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-accent',
        active && 'bg-accent'
      )}
    >
      <TrainRowContent v={v} />
    </button>
  );
}

export function TrainRowContent({ v }: { v: RunningTrain }) {
  const status = v.next?.realtime ? delayLabel(v.next.realtime) : null;
  const arrives = expected(v.arrives);
  const nextIn = v.next ? relativeDeparture(expected(v.next)) : null;
  // By time, the same way as the train view's bar; moves along with each vehicles refresh
  const progress = journeyFraction(expectedMs(v.departs), expectedMs(v.arrives));
  return (
    <>
      {/* The line's colour appears once, as the badge's dot; the rest of the row stays neutral */}
      <span className="w-[4.5rem] shrink-0">
        <RouteBadge route={v.route} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 leading-tight">
        <span className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 truncate text-[15px]">
            <span className="font-heading font-bold tabular-nums">{numberOf(v)}</span>
            <span className="text-muted-foreground"> to </span>
            <span className="font-medium">{v.headsign}</span>
          </span>
          {/* Arrival at its last stop (predicted when Metra has a prediction) */}
          <span
            className="shrink-0 font-heading text-sm font-semibold text-muted-foreground tabular-nums"
            title={status ? `Arrives ${formatClock(arrives)} · ${status}` : `Arrives ${formatClock(arrives)}`}
          >
            {formatClock(arrives)}
            {status && <span className="sr-only">, {status}</span>}
          </span>
        </span>
        <span
          className="relative h-1 rounded-full bg-muted"
          aria-hidden="true"
          data-progress={Math.round(progress * 100)}
        >
          <span
            className="absolute inset-y-0 left-0 rounded-full bg-foreground/35"
            style={{ width: `${progress * 100}%` }}
          />
          <span
            className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-card"
            style={{ left: `${progress * 100}%` }}
          />
        </span>
        <span className="truncate text-[13px] text-muted-foreground">
          {v.next && (
            <>
              {v.next.isLast ? 'Arriving' : v.next.name}
              {nextIn === 'Now' ? ' now' : ` ${nextIn}`}
            </>
          )}
        </span>
      </span>
    </>
  );
}
