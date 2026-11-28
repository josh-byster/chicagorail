/**
 * Trip planner card: From / To / Date
 *
 * The single input surface on the home screen. Leaving the destination empty
 * asks for a departures board; filling it asks for a trip.
 */

import { useState } from 'react';
import { ArrowUpDown, CalendarDays, CircleDot, MapPin, X } from 'lucide-react';
import { format, isWeekend } from 'date-fns';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Card } from '@/components/ui/card';
import { RouteDot } from '@/components/RouteBadge';
import { useStationPicker } from '@/hooks/useStationPicker';
import { APP_CONFIG } from '@/config';
import { cn } from '@/lib/utils';
import type { Route, Stop } from '@/types/transit';

interface TripPlannerProps {
  fromStop: Stop | null;
  toStop: Stop | null;
  fromRoutes: Route[];
  selectedDate: Date;
  isToday: boolean;
  isTomorrow: boolean;
  onDateChange: (date: Date | undefined) => void;
  onClearFrom: () => void;
  onClearTo: () => void;
  onSwap: () => void;
}

export function TripPlanner({
  fromStop,
  toStop,
  fromRoutes,
  selectedDate,
  isToday,
  isTomorrow,
  onDateChange,
  onClearFrom,
  onClearTo,
  onSwap,
}: TripPlannerProps) {
  const openPicker = useStationPicker();
  const canSwap = !!fromStop && !!toStop;

  return (
    <Card className="p-3 sm:p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div className="flex min-w-0 flex-col gap-2">
          <StationField
            label="From"
            icon={<CircleDot className="size-4 text-muted-foreground" />}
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
            icon={<MapPin className="size-4 text-muted-foreground" />}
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
          className="flex size-9 items-center justify-center rounded-md border bg-background text-muted-foreground shadow-xs transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40 dark:bg-input/30"
        >
          <ArrowUpDown className="size-4" />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
        <div role="group" aria-label="Date" className="inline-flex h-9 items-center rounded-lg bg-muted p-[3px]">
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
        <span className="ml-auto text-xs text-muted-foreground">
          {isWeekend(selectedDate) ? 'Weekend' : 'Weekday'} schedule
        </span>
      </div>
    </Card>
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
          'flex h-12 w-full items-center gap-3 rounded-lg border bg-background pl-3 text-left shadow-xs transition-[color,box-shadow,background-color] outline-none hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30',
          stop ? 'pr-11' : 'pr-3'
        )}
      >
        {icon}
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
          <span className={cn('truncate text-sm font-medium', !stop && 'text-muted-foreground')}>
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
          className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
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
        'inline-flex h-full items-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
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
          onSelect={(date) => {
            onDateChange(date);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
