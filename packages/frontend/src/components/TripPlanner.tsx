/**
 * The pieces of the search pane: the From / To fields, the date chooser, and a
 * row for a running train.
 */

import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeftRight, ArrowRight, ArrowUpDown, CalendarDays, ChevronDown, CircleDot, MapPin, X } from 'lucide-react';
import { format } from 'date-fns';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { StatusText } from '@/components/Realtime';
import { RouteMark } from '@/components/RouteBadge';
import { RunBar } from '@/components/RunBar';
import { LineBars } from '@/components/LineBars';
import { Ticker } from '@/components/Ticker';
import { useNow } from '@/hooks/useNow';
import { useStationPicker, type StationField } from '@/hooks/useStationPicker';
import { APP_CONFIG } from '@/config';
import { withoutLines } from '@/map/cta';
import { cn } from '@/lib/utils';
import { numberOf } from '@/lib/vehicles';
import { calendarDate, tomorrow } from '@/lib/serviceDay';
import { chicagoToday, formatClock, relativeDeparture } from '@/lib/time';
import { expected, expectedMs, isOverdue, isShifted } from '@/lib/liveTime';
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

/**
 * From and To, each opening the station search. A form while there's a question
 * to ask; once it's answered (and so can be swapped), a single line over the answer.
 */
export function TripFields(props: TripFieldsProps) {
  return props.onSwap ? <TripSummary {...props} /> : <TripForm {...props} />;
}

/** "Chicago Union Station → Naperville", each part a button that changes it. Two lines when the names are long. */
function TripSummary({ fromStop, toStop, onClearTo, onSwap, onEdit }: TripFieldsProps) {
  const picker = useStationPicker();
  const openPicker = onEdit ?? picker;
  const fields = useRef<HTMLDivElement>(null);
  const [turns, setTurns] = useState(0);
  const from = fromStop?.stop_id;
  const to = toStop?.stop_id;
  const previous = useRef({ from, to });
  useLayoutEffect(() => {
    const reversed = from && to && from !== to && previous.current.from === to && previous.current.to === from;
    previous.current = { from, to };
    if (!reversed || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Each name comes in from the side it was on
    fields.current?.querySelectorAll('[data-station-name]').forEach((name, i) =>
      name.animate([{ opacity: 0, transform: `translateX(${i === 0 ? 24 : -24}px)` }, {}], {
        duration: 300,
        easing: 'cubic-bezier(0.3, 0.7, 0.1, 1)',
      })
    );
  }, [from, to]);
  return (
    <div className="flex items-center rounded-2xl bg-card">
      <div ref={fields} className="flex min-w-0 flex-1 flex-wrap items-center pl-3.5">
        <SummaryStation label="From" stop={fromStop} placeholder="Choose a station" onOpen={() => openPicker('from')} />
        <span className="flex max-w-full min-w-0 items-center">
          <ArrowRight className="mr-2.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <SummaryStation label="To" stop={toStop} placeholder="Anywhere" onOpen={() => openPicker('to')} />
          {toStop && onClearTo && (
            <button
              type="button"
              onClick={onClearTo}
              aria-label="Clear destination"
              className="pressable -ml-1.5 flex h-11 w-8 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X className="size-4" />
            </button>
          )}
        </span>
      </div>
      {fromStop && toStop && (
        <button
          type="button"
          onClick={() => {
            setTurns(turns + 1);
            onSwap?.();
          }}
          aria-label="Swap origin and destination"
          className="pressable flex size-11 shrink-0 items-center justify-center self-stretch rounded-2xl hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ArrowLeftRight
            className="size-4 transition-[rotate] duration-(--t-move) ease-(--ease-spring) motion-reduce:transition-none"
            style={{ rotate: `${turns * 180}deg` }}
          />
        </button>
      )}
    </div>
  );
}

function SummaryStation({ label, stop, placeholder, onOpen }: { label: string; stop: Stop | null; placeholder: string; onOpen: () => void }) {
  const short = stop && withoutLines(stop.stop_name);
  return (
    <button
      type="button"
      onClick={onOpen}
      title={stop?.stop_name}
      className="pressable flex h-11 max-w-full min-w-0 items-center gap-1 rounded-lg pr-2.5 text-left text-[15px] font-semibold tracking-tight hover:underline hover:decoration-muted-foreground/60 hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="sr-only">{label} </span>
      <span className={cn('truncate', !stop && 'font-medium text-muted-foreground')} data-station-name>
        {short ?? placeholder}
      </span>
      {/* The lines tell apart stations with one name; on screen the board says them */}
      {stop && short !== stop.stop_name && <span className="sr-only">{stop.stop_name.slice(short!.length)}</span>}
      {!stop && <ChevronDown className="size-4 shrink-0 text-muted-foreground" />}
    </button>
  );
}

function TripForm({ fromStop, toStop, onClearFrom, onClearTo, onSwap, onEdit }: TripFieldsProps) {
  const picker = useStationPicker();
  const openPicker = onEdit ?? picker;
  const canSwap = !!fromStop && !!toStop;
  return (
    <div className="@container relative flex flex-col gap-2">
      <StationField
        label="From"
        icon={<CircleDot className="size-4 shrink-0" />}
        stop={fromStop}
        placeholder={onClearFrom ? 'Choose a station' : 'Choose station'}
        onOpen={() => openPicker('from')}
        onClear={onClearFrom}
        clearLabel="Clear origin"
        trailing={fromStop && <span className="hidden @sm:block"><LineBars stopId={fromStop.stop_id} /></span>}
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
        className="ticket-swap absolute top-1/2 right-10 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border bg-popover hover:enabled:bg-accent disabled:text-muted-foreground"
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
    // Up against the question above it
    <div role="group" aria-label="Date" className="relative -mt-2 grid h-9 grid-cols-3 rounded-full bg-card p-0.5">
      <span
        aria-hidden="true"
        className="absolute inset-y-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-full bg-popover ring-1 ring-border transition-[translate] duration-(--t-move) ease-(--ease-move) motion-reduce:transition-none dark:bg-secondary"
        style={{ translate: `${(isToday ? 0 : isTomorrow ? 1 : 2) * 100}% 0` }}
      />
      <Segment active={isToday} onClick={() => onDateChange(calendarDate(chicagoToday()))}>
        Today
      </Segment>
      <Segment active={isTomorrow} onClick={() => onDateChange(calendarDate(tomorrow()))}>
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
          'flex h-[54px] w-full items-center gap-2.5 rounded-2xl bg-foreground/[0.06] pl-4 text-left text-[15px] transition-colors hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-ring',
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
          className="absolute top-1/2 right-2.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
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
        // Taller to the touch than it looks
        'relative inline-flex h-full items-center justify-center gap-1.5 rounded-full px-1 text-[13px] font-semibold whitespace-nowrap transition-colors outline-none after:absolute after:inset-x-0 after:-inset-y-1 focus-visible:ring-[3px] focus-visible:ring-ring',
        active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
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

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Segment active={!isPreset}>
          <CalendarDays className="size-3.5" />
          {isPreset ? 'Date' : format(selectedDate, APP_CONFIG.dateFormats.datePicker)}
        </Segment>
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
        'pressable flex w-full items-start gap-3 rounded-2xl px-2 py-3 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50',
        active && 'bg-accent'
      )}
    >
      <TrainRowContent v={v} />
    </button>
  );
}

export function TrainRowContent({ v }: { v: RunningTrain }) {
  const now = useNow();
  const { next } = v;
  const arrives = expected(v.arrives);
  const overdue = next && isOverdue(next, now);
  const nextIn = next && (overdue ? `due ${formatClock(next.scheduled)}` : relativeDeparture(expected(next), now));
  // Metra often says nothing more about a stop once its time has gone, but still does about the ones after
  const running = next?.realtime ?? v.arrives.realtime;
  // By time, the same way as the train view's bar
  const progress = journeyFraction(expectedMs(v.departs), expectedMs(v.arrives), now);
  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 truncate text-[15px]">
            <span className="font-semibold tabular-nums">{numberOf(v)}</span>
            <span className="text-muted-foreground"> to </span>
            <span className="font-semibold">{v.headsign}</span>
          </span>
          {/* Arrival at its last stop (predicted when Metra has a prediction) */}
          <span className="shrink-0 text-[15px] font-semibold tabular-nums" title={`Arrives ${formatClock(arrives)}`}>
            <span className="sr-only">arrives </span>
            {isShifted(v.arrives) && (
              <s className="mr-1.5 text-[13px] font-normal text-muted-foreground">{formatClock(v.arrives.scheduled)}</s>
            )}
            <Ticker>{formatClock(arrives)}</Ticker>
          </span>
        </span>
        <RunBar className="mt-2 mb-1.5" fraction={progress} color={`#${v.route.route_color}`} />
        <span className="flex items-baseline gap-3 text-[13px] text-muted-foreground">
          <span className="min-w-0 flex-1 truncate">
            <RouteMark route={v.route} className="mr-1.5 inline-block align-[-1.5px]" />
            {v.route.route_short_name}
            {next && (
              <>
                {' · '}
                {next.isLast ? (overdue ? 'Arrival' : 'Arriving') : next.name}
                {overdue && !next.isLast && ','} <Ticker>{nextIn === 'Now' ? 'now' : nextIn!}</Ticker>
              </>
            )}
          </span>
          {running ? <StatusText realtime={running} /> : next && !next.live && <span>Scheduled</span>}
        </span>
      </span>
    </>
  );
}
