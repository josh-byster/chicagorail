/**
 * The pieces of the search pane: the From / To fields, the date chooser, and a
 * row for a running train.
 */

import { useState } from 'react';
import { ArrowUpDown, CalendarDays, CircleDot, MapPin, X } from 'lucide-react';
import { format, startOfToday } from 'date-fns';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RouteDot } from '@/components/RouteBadge';
import { useStationPicker, type StationField } from '@/hooks/useStationPicker';
import { APP_CONFIG } from '@/config';
import { cn } from '@/lib/utils';
import { numberOf } from '@/lib/vehicles';
import { formatClock, journeyFraction, minutesUntil } from '@/lib/trainInfo';
import type { Route, Stop } from '@/types/transit';
import type { Vehicle } from '@/hooks/useVehicles';

interface TripFieldsProps {
  fromStop: Stop | null;
  toStop: Stop | null;
  fromRoutes: Route[];
  onClearFrom: () => void;
  onClearTo: () => void;
  onSwap: () => void;
  /** Edit a field in place; without it the ⌘K station search opens */
  onEdit?: (field: StationField) => void;
}

/** From and To, each opening the station search, with a swap between them */
export function TripFields({ fromStop, toStop, fromRoutes, onClearFrom, onClearTo, onSwap, onEdit }: TripFieldsProps) {
  const picker = useStationPicker();
  const openPicker = onEdit ?? picker;
  const canSwap = !!fromStop && !!toStop;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <div className="flex min-w-0 flex-col gap-2.5">
        <StationField
          label="From"
          icon={<CircleDot className="size-5 text-muted-foreground" />}
          stop={fromStop}
          placeholder="Choose a station"
          onOpen={() => openPicker('from')}
          onClear={onClearFrom}
          clearLabel="Clear origin"
          trailing={
            fromRoutes.length > 0 && (
              <span className="flex shrink-0 gap-1" aria-hidden="true">
                {fromRoutes.map((route) => (
                  <RouteDot key={route.route_id} route={route} />
                ))}
              </span>
            )
          }
        />
        <StationField
          label="To"
          icon={<MapPin className="size-5 text-muted-foreground" />}
          stop={toStop}
          placeholder="Anywhere"
          onOpen={() => openPicker('to')}
          onClear={onClearTo}
          clearLabel="Clear destination"
        />
      </div>
      <button
        type="button"
        onClick={onSwap}
        disabled={!canSwap}
        aria-label="Swap origin and destination"
        className="flex size-11 items-center justify-center rounded-xl border bg-background text-muted-foreground shadow-xs transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40 dark:bg-input/30"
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
    <div role="group" aria-label="Date" className="inline-flex h-11 items-center rounded-xl bg-muted p-1">
      <Segment active={isToday} onClick={() => onDateChange(new Date())}>
        Today
      </Segment>
      <Segment
        active={isTomorrow}
        onClick={() => {
          const tomorrow = new Date();
          tomorrow.setDate(tomorrow.getDate() + 1);
          onDateChange(tomorrow);
        }}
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
  onClear: () => void;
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
          'flex h-16 w-full items-center gap-3.5 rounded-xl border bg-background pl-4 text-left shadow-xs transition-[color,box-shadow,background-color] outline-none hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30',
          stop ? 'pr-12' : 'pr-4'
        )}
      >
        {icon}
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
          <span className={cn('truncate text-base font-medium', !stop && 'text-muted-foreground')}>
            {stop?.stop_name ?? placeholder}
          </span>
        </span>
        {trailing}
      </button>
      {stop && (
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
        'inline-flex h-full items-center gap-1.5 rounded-lg px-4 text-[15px] font-medium whitespace-nowrap transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        active
          ? 'bg-background text-foreground shadow-sm dark:bg-input/40'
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
          disabled={{ before: startOfToday() }}
          startMonth={startOfToday()}
          onSelect={(date) => {
            onDateChange(date);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function lateness(v: Vehicle): { text: string; tone: string } | null {
  const { state, delay_seconds } = v.realtime;
  const min = delay_seconds === null ? 0 : Math.max(1, Math.round(Math.abs(delay_seconds) / 60));
  if (state === 'late') return { text: `${min} min late`, tone: 'text-amber-600 dark:text-amber-400' };
  if (state === 'early') return { text: `${min} min early`, tone: 'text-sky-600 dark:text-sky-400' };
  if (state === 'on_time') return { text: 'On time', tone: 'text-emerald-600 dark:text-emerald-400' };
  return null;
}

/** A running train: its line, number, destination, next stop and how it's running */
export function TrainRow({ v, active, onSelect }: { v: Vehicle; active: boolean; onSelect: (v: Vehicle) => void }) {
  const status = lateness(v);
  const arrives = v.destination_arrival.realtime.predicted ?? v.destination_arrival.scheduled;
  const nextAt = v.stop_arrival ? (v.stop_arrival.realtime.predicted ?? v.stop_arrival.scheduled) : null;
  const nextIn = nextAt === null ? null : minutesUntil(nextAt);
  // Where along its run: just short of the stop it's heading to
  // By time, the same way as the train view's bar
  // origin_departure is new in the API: an older server without it gets an empty bar rather than a crash
  const origin = (v as Partial<Vehicle>).origin_departure;
  const departs = origin ? Date.parse(origin.realtime.predicted ?? origin.scheduled) : Date.parse(arrives);
  // Rows re-render with each vehicles refresh, which moves the bar along
  const progress = journeyFraction(departs, Date.parse(arrives));
  return (
    <button
      type="button"
      onClick={() => onSelect(v)}
      className={cn(
        'flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-accent',
        active && 'bg-accent'
      )}
    >
      {/* The line's colour appears once, as the badge's dot; the rest of the row stays neutral */}
      <span className="w-[4.5rem] shrink-0">
        <span
          className="inline-flex h-6 items-center gap-1.5 rounded-md border bg-background px-2 text-xs font-medium whitespace-nowrap dark:bg-input/30"
          title={v.route.long_name ?? undefined}
        >
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: `#${v.route.color ?? '71717A'}` }}
          />
          {v.route.short_name ?? v.route.route_id}
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 leading-tight">
        <span className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 truncate text-[15px]">
            <span className="font-heading font-bold tabular-nums">{numberOf(v)}</span>
            <span className="text-muted-foreground"> to </span>
            <span className="font-medium">{v.trip.headsign ?? v.trip.destination.name}</span>
          </span>
          {/* Arrival at its last stop (predicted when Metra has a prediction) */}
          <span
            className="shrink-0 font-heading text-sm font-semibold text-muted-foreground tabular-nums"
            title={status ? `Arrives ${formatClock(arrives)} · ${status.text}` : `Arrives ${formatClock(arrives)}`}
          >
            {formatClock(arrives)}
            {status && <span className="sr-only">, {status.text}</span>}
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
          {v.stop && (
            <>
              {v.stop.stop_id === v.trip.destination.stop_id ? 'Arriving' : v.stop.name}
              {nextIn !== null && (nextIn <= 0 ? ' now' : ` in ${nextIn} min`)}
            </>
          )}
        </span>
      </span>
    </button>
  );
}
