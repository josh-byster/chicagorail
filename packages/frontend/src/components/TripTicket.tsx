import { useEffect, useState, type CSSProperties } from 'react';
import { ArrowRight, CalendarDays, ChevronDown } from 'lucide-react';
import { format } from 'date-fns';
import { chicagoToday } from '@/lib/time';
import { calendarDate } from '@/lib/serviceDay';
import { Button } from './ui/button';
import { Card, CardFooter, CardHeader } from './ui/card';
import { Calendar } from './ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { TripFields } from './TripPlanner';
import type { EntryPoint } from '@/lib/links';

const branches = ['#247751', '#eeae14', '#e86537', '#8474bc', '#2470b2'];

function RailLines() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // Start the clock after a painted frame, even on a cold development load.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setReady(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <svg
      className="ticket-lines max-h-[52px] w-[43%] shrink-0"
      data-ready={ready}
      viewBox="0 0 200 110"
      preserveAspectRatio="xMaxYMid meet"
      fill="none"
      aria-hidden="true"
    >
      {branches.map((color, index) => {
        const n = index - 2;
        const y = 55 + n * 24;
        return (
          <g key={color} stroke={color} style={{ '--stagger': `${index * 55}ms` } as CSSProperties}>
            <path
              d={`M75 55 Q80 55 88 ${55 + n * 9} L116 ${55 + n * 21} Q126 ${y} 138 ${y} H202`}
              strokeWidth="5"
              pathLength="1"
            />
            <circle cx="168" cy={y} r="4.5" fill="var(--card)" strokeWidth="3" />
          </g>
        );
      })}
      <path d="M11 55H75" stroke="currentColor" strokeWidth="5" pathLength="1" />
      <circle cx="11" cy="55" r="8" fill="var(--card)" stroke="currentColor" strokeWidth="4" />
    </svg>
  );
}

interface TripTicketProps {
  selectedDate: Date;
  isToday: boolean;
  isTomorrow: boolean;
  onDateChange: (date: Date) => void;
  onEnter: (entry: EntryPoint) => void;
}

export function TripTicket({ selectedDate, isToday, isTomorrow, onDateChange, onEnter }: TripTicketProps) {
  const [open, setOpen] = useState(false);
  const today = calendarDate(chicagoToday());
  return (
    <Card className="overflow-hidden">
      <CardHeader className="h-16 py-0 pr-0 sm:px-4 sm:pr-0">
        <h2 className="text-lg font-semibold tracking-tight">Plan a trip</h2>
        <RailLines />
      </CardHeader>
      <div className="px-4">
        <TripFields
          fromStop={null}
          toStop={null}
          onEdit={(field) => onEnter(field === 'from' ? 'trip' : 'destination')}
        />
      </div>
      <CardFooter className="border-t-0 px-4 py-4 sm:px-4">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button variant="secondary" className="h-11">
              <CalendarDays data-icon="inline-start" />
              {isToday ? 'Today' : isTomorrow ? 'Tomorrow' : format(selectedDate, 'MMM d')}
              <ChevronDown data-icon="inline-end" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-auto p-0">
            <Calendar
              mode="single"
              selected={selectedDate}
              defaultMonth={selectedDate}
              startMonth={today}
              disabled={{ before: today }}
              onSelect={(date) => {
                if (date) onDateChange(date);
                setOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
        <Button className="group/find h-11 flex-1" onClick={() => onEnter('trip')}>
          Find trains
          <ArrowRight data-icon="inline-end" className="motion-safe:transition-transform motion-safe:group-hover/find:translate-x-1" />
        </Button>
      </CardFooter>
    </Card>
  );
}
