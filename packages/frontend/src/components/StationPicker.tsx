/**
 * Station search modal
 *
 * A command palette that can be opened from anywhere (⌘K, the trip planner). Selecting a station writes it to the `from` or `to` URL
 * param and returns to the results view.
 */

import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { Command as CommandPrimitive } from 'cmdk';
import { pathAfter } from '@/lib/homeQuestion';
import { matchIn } from '@/lib/highlight';
import { aliasFor } from '@/lib/stations';
import { chicagoToday } from '@/lib/time';
import { useAhead } from '@/hooks/useAhead';
import { useSteps } from '@/hooks/useSteps';
import { useHomeQuestion } from '@/hooks/useHomeQuestion';
import { cn } from '@/lib/utils';
import { LocateFixed, Search, X } from 'lucide-react';
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from '@/components/ui/command';
import { useStationSearch, useStations } from '@/hooks/useStations';
import {
  StationPickerContext,
  type OpenPicker,
  type StationField,
} from '@/hooks/useStationPicker';
import { useNearby } from '@/hooks/useNearby';
import { useRecentStops } from '@/hooks/useRecent';
import { APP_CONFIG } from '@/config';
import { byName, formatMiles, nearest } from '@/lib/nearby';
import { trainMatches } from '@/lib/vehicles';
import { LineBars } from './LineBars';
import { TrainRowContent } from './TripPlanner';
import type { RunningTrain, Stop } from '@/types/transit';

export function StationPickerProvider({ children }: { children: React.ReactNode }) {
  const [field, setField] = useState<StationField | null>(null);
  const [query, setQuery] = useState('');
  const { go } = useSteps();
  const [searchParams] = useSearchParams();
  const { addRecentStop } = useRecentStops();

  const open = useCallback<OpenPicker>((next) => {
    setQuery('');
    setField(next);
  }, []);

  const close = useCallback(() => setField(null), []);

  // ⌘K / Ctrl+K opens station search from anywhere
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      open('from');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const handleSelect = useCallback(
    (stop: Stop) => {
      if (!field) return;
      addRecentStop(stop);

      close();
      // From any page, the home page's question with this station in it
      go(pathAfter(searchParams, { type: 'choose', field, stopId: stop.stop_id }, chicagoToday()));
    },
    [field, addRecentStop, searchParams, go, close]
  );

  const label = field === 'to' ? 'Search for a destination' : 'Search for a station';

  return (
    <StationPickerContext.Provider value={open}>
      {children}
      <Dialog.Root open={field !== null} onOpenChange={(next) => !next && close()}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
          <Dialog.Content
            aria-label={label}
            aria-describedby={undefined}
            className="fixed inset-x-0 top-[12vh] z-50 mx-auto flex max-h-[72vh] w-[calc(100%-2rem)] max-w-lg flex-col overflow-hidden rounded-3xl border bg-popover text-popover-foreground outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
          >
            <Dialog.Title className="sr-only">{label}</Dialog.Title>
            <StationSearch
              field={field ?? 'from'}
              query={query}
              onQueryChange={setQuery}
              onSelect={handleSelect}
              onClose={close}
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </StationPickerContext.Provider>
  );
}

interface StationSearchProps {
  field: StationField;
  query: string;
  onQueryChange: (value: string) => void;
  onSelect: (stop: Stop) => void;
  onClose: () => void;
  /** Putting the search away leaves something else on the screen than Back, beside it, would */
  canCancel?: boolean;
  /** `inline`: the field itself turns into the search, with results right under it */
  variant?: 'dialog' | 'inline';
  /** Shown above the input in the inline variant, like the field it replaces */
  label?: string;
  /** Beside the input, in the same row that stays at the top: Back, when nothing else is up there */
  leading?: React.ReactNode;
  icon?: React.ReactNode;
  lookup?: { trains: RunningTrain[]; openTrain: (tripId: string, day: string) => void };
}

/** Station search: the ⌘K dialog's body, or inline in place of a From / To field */
export function StationSearch({
  field,
  query,
  onQueryChange,
  onSelect,
  onClose,
  canCancel = false,
  variant = 'dialog',
  label,
  leading,
  icon,
  lookup,
}: StationSearchProps) {
  const inline = variant === 'inline';
  const input = useRef<HTMLInputElement>(null);
  // Preserve the input (and the phone keyboard) as the trip moves to its second stop.
  useLayoutEffect(() => {
    if (inline) input.current?.focus({ preventScroll: true });
  }, [field, inline]);
  // What's typed has its best match first, wherever the list was scrolled to
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef(query);
  useLayoutEffect(() => {
    if (typed.current === query) return;
    typed.current = query;
    // Before it's drawn, but after cmdk, which scrolls to whichever row was picked out until now
    const frame = requestAnimationFrame(() =>
      (inline ? list.current?.closest('[data-pane]') : list.current)?.scrollTo?.({ top: 0 })
    );
    return () => cancelAnimationFrame(frame);
  }, [query, inline]);
  const { from: fromId, to: toId, date: dateString } = useHomeQuestion().question;
  const fixedId = field === 'to' ? fromId : toId;
  const { stops, unreachable, connectsWith, isChecking, isUnchecked, retry } = useStationSearch(
    query,
    fixedId ? { stopId: fixedId, field, date: dateString } : null
  );
  const ahead = useAhead();
  const { data: recentStops } = useRecentStops();
  const allStations = useStations();
  const hasQuery = query.trim().length >= APP_CONFIG.search.minQueryLength;
  // The same from one letter to the next, so that hundreds of rows aren't drawn again for each
  const pick = useRef(onSelect);
  useLayoutEffect(() => {
    pick.current = onSelect;
  });
  const matching = hasQuery || fixedId ? query : '';
  const row = useMemo<RowProps>(
    () => ({
      query: matching,
      onSelect: (stop) => pick.current(stop),
      ahead: (stop) => ahead({ type: 'choose', field, stopId: stop.stop_id }),
    }),
    [matching, ahead, field]
  );
  const browsing = inline && !fixedId && !hasQuery;
  const { where, find } = useNearby(browsing);
  const near = useMemo(() => (where.state === 'here' ? nearest(allStations, where.point) : []), [where, allStations]);
  // Each station is in the list once
  const recent = browsing ? recentStops.filter((stop) => !near.some((n) => n.stop.stop_id === stop.stop_id)) : recentStops;
  const others = useMemo(
    () =>
      allStations
        .filter((stop) => ![...recentStops, ...near.map((n) => n.stop)].some((listed) => listed.stop_id === stop.stop_id))
        .sort(byName),
    [allStations, recentStops, near]
  );
  const term = query.trim().toLowerCase();
  const trains = lookup && term ? lookup.trains.filter(v => trainMatches(v, term)) : [];
  const groupClass = 'relative px-2 pb-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[13px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground';

  return (
    <Command className={cn('rounded-none bg-transparent focus-within:ring-0', inline && 'overflow-visible')} shouldFilter={false}>
      {inline ? (
        <div className={cn('sticky z-[5] flex items-center gap-2 bg-panel pb-2', leading ? 'top-0 beside:pt-4' : 'top-14 -mt-1 pt-1')}>
          {leading}
          <div className="flex h-13 min-w-0 flex-1 items-center gap-3 rounded-full bg-card pr-1 pl-4.5">
            {lookup ? <Search className="size-5 shrink-0" /> : icon}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
              {label && !lookup && <span className="truncate text-xs font-medium text-muted-foreground">{label}</span>}
              <CommandPrimitive.Input
                ref={input}
                value={query}
                onValueChange={onQueryChange}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    onClose();
                  }
                }}
                placeholder={lookup ? 'Station, train or line' : field === 'to' ? 'Choose destination' : 'Choose origin'}
                aria-label={lookup ? 'Search stations, trains or lines' : `${label}: search stations`}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
                className="min-w-0 bg-transparent text-base font-medium outline-none placeholder:font-normal placeholder:text-muted-foreground"
              />
            </span>
            {(query || canCancel) && (
              <button
                type="button"
                onClick={() => {
                  if (!query) return onClose();
                  onQueryChange('');
                  input.current?.focus();
                }}
                aria-label={query ? 'Clear search' : 'Cancel'}
                className="pressable flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex h-14 items-center gap-3 border-b pr-1.5 pl-4">
        <Search className="size-5 shrink-0 text-muted-foreground" />
        <CommandPrimitive.Input
          autoFocus
          value={query}
          onValueChange={onQueryChange}
          placeholder="Search stations"
          aria-label="Search stations"
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close search"
          className="ml-auto flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      )}

      {connectsWith && !inline && (
        <p className="border-b bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
          Direct trains {field === 'to' ? 'from' : 'to'}{' '}
          <strong className="font-medium text-foreground">{connectsWith.stop_name}</strong>
          {' · '}{dateString}. Availability covers the whole day.
        </p>
      )}
      <CommandList
        ref={list}
        data-browsing={!query}
        className={cn(
          'max-h-none flex-1 py-2',
          inline ? '-mx-4 mt-1 overflow-visible' : 'overflow-y-auto',
          // Direct connections are a moment behind, and come in when they're here
          inline && !fixedId && 'search-results'
        )}
      >
        {isChecking && <ConnectionStatus />}
        {isUnchecked && (
          <div role="status" className="flex flex-col gap-2 px-4 py-3 text-sm text-muted-foreground">
            <p>Couldn’t check connections. You can still search all stations.</p>
            <button type="button" onClick={() => retry()} className="self-start underline underline-offset-4">Try again</button>
          </div>
        )}
        {connectsWith ? (
          <>
            {stops.length > 0 && (
              <CommandGroup heading="Direct connections" className={cn(groupClass, 'search-results')}>
                <StationRows stops={stops} {...row} />
              </CommandGroup>
            )}
            {stops.length === 0 && (
              <p role="status" className="px-4 py-3 text-sm text-muted-foreground">
                {query.trim() ? 'No matching direct connections.' : 'No direct trains on this date. Try another date.'}
              </p>
            )}
            {unreachable.length > 0 && (!inline || query.trim()) && (
              <CommandGroup heading={inline ? 'No direct train' : 'Unavailable for this trip'} className={groupClass}>
                {unreachable.map(stop => (
                  <StationRow key={stop.stop_id} stop={stop} {...row}
                    unavailableReason={inline ? '' : stop.stop_id === fixedId ? 'Same station' : 'No direct train on this date'} unavailable />
                ))}
              </CommandGroup>
            )}
          </>
        ) : !isChecking && (
          <>
            {hasQuery && stops.length > 0 && (
              <CommandGroup heading="Stations" className={groupClass}>
                <StationRows stops={stops} {...row} />
              </CommandGroup>
            )}
            {trains.length > 0 && lookup && (
              <CommandGroup heading="Trains" className={groupClass}>
                {trains.map(v => (
                  <CommandItem
                    key={`${v.trip_id}-${v.service_date}`}
                    value={`train-${v.trip_id}-${v.service_date}`}
                    onSelect={() => lookup.openTrain(v.trip_id, v.service_date)}
                    className="cursor-pointer scroll-mt-36 items-center gap-3.5 rounded-2xl px-2 py-2.5 active:bg-accent data-[selected=true]:bg-accent [&>svg:last-child]:hidden"
                  >
                    <TrainRowContent v={v} />
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {hasQuery && stops.length === 0 && trains.length === 0 && (
              <CommandEmpty className={cn(inline && 'px-4 py-3 text-left text-muted-foreground')}>{lookup ? `Nothing matches “${query.trim()}”.` : 'No stations found.'}</CommandEmpty>
            )}
            {browsing && near.length > 0 && (
              <CommandGroup heading="Near you" className={groupClass}>
                {near.map(({ stop, miles }) => (
                  <StationRow key={stop.stop_id} stop={stop} away={formatMiles(miles)} {...row} />
                ))}
              </CommandGroup>
            )}
            {!hasQuery && recent.length > 0 && (
              <CommandGroup heading="Recent" className={groupClass}>
                {recent.map(stop => <StationRow key={stop.stop_id} stop={stop} {...row} />)}
              </CommandGroup>
            )}
            {browsing && near.length === 0 && 'geolocation' in navigator && (
              <CommandGroup className={groupClass}>
                <CommandItem
                  value="near-me"
                  disabled={where.state === 'finding' || where.state === 'here'}
                  onSelect={find}
                  className="min-h-13 cursor-pointer gap-3 rounded-2xl px-2 text-[15px] font-medium active:bg-accent data-[disabled=true]:opacity-60 data-[selected=true]:bg-accent [&>svg:last-child]:hidden"
                >
                  <LocateFixed className="size-5" aria-hidden="true" />
                  <span aria-live="polite">{NEAR_ME[where.state]}</span>
                </CommandItem>
              </CommandGroup>
            )}
            {!hasQuery && inline && (
              <CommandGroup heading="All stations" className={groupClass}>
                <StationRows stops={others} {...row} />
              </CommandGroup>
            )}
            {!hasQuery && !inline && recentStops.length === 0 && (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">Type at least {APP_CONFIG.search.minQueryLength} characters to search.</p>
            )}
          </>
        )}
      </CommandList>

      <div className={cn('hidden items-center gap-4 border-t bg-muted/40 px-4 py-2 text-xs text-muted-foreground', !inline && 'sm:flex')}>
        <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd> to move</span>
        <span className="flex items-center gap-1.5"><Kbd>↵</Kbd> to select</span>
        <span className="flex items-center gap-1.5"><Kbd>esc</Kbd> to close</span>
      </div>
    </Command>
  );
}

/** What the row that looks for the closest stations says */
const NEAR_ME = {
  unasked: 'Stations near me',
  finding: 'Finding stations near you…',
  refused: 'Your browser has location turned off for this site',
  unknown: 'Couldn’t find where you are. Try again',
  here: 'No stations near you',
};

// Most checks finish within a few frames. Only announce a noticeable wait.
function ConnectionStatus() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 400);
    return () => window.clearTimeout(timer);
  }, []);

  return visible ? (
    <p role="status" className="px-4 py-6 text-center text-sm text-muted-foreground">
      Checking direct connections…
    </p>
  ) : null;
}

interface RowProps {
  query: string;
  onSelect: (stop: Stop) => void;
  /** What picking it will need, asked for as it's pressed */
  ahead: (stop: Stop) => ReturnType<ReturnType<typeof useAhead>>;
}

/** More than fit on most screens */
const AT_ONCE = 24;
/** Most people type, and hundreds of rows made in the meantime would be in the way of every letter */
const REST_MS = 2_500;

/** A list of stations: a screenful at once, so a search opens on the tap, and the hundreds below as it's scrolled or left alone */
const StationRows = memo(function StationRows({ stops, ...row }: { stops: readonly Stop[] } & RowProps) {
  const [all, setAll] = useState(false);
  const more = useRef<HTMLSpanElement>(null);
  const hasMore = !all && stops.length > AT_ONCE;
  useEffect(() => {
    if (!hasMore) return;
    const showAll = () => startTransition(() => setAll(true));
    const later = setTimeout(showAll, REST_MS);
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => entry.isIntersecting && showAll()) : null;
    if (more.current) observer?.observe(more.current);
    return () => {
      clearTimeout(later);
      observer?.disconnect();
    };
  }, [hasMore]);
  return (
    <>
      {(all ? stops : stops.slice(0, AT_ONCE)).map((stop) => (
        <StationRow key={stop.stop_id} stop={stop} {...row} />
      ))}
      {/* In sight ten rows before the last of them */}
      {hasMore && <span ref={more} aria-hidden="true" className="absolute bottom-0 h-150" />}
    </>
  );
});

const StationRow = memo(function StationRow({ stop, query, onSelect, ahead, away, unavailableReason, unavailable }: RowProps & {
  stop: Stop;
  /** How far it is */
  away?: string;
  unavailableReason?: string;
  unavailable?: boolean;
}) {
  const off = unavailable || !!unavailableReason;
  const detail = unavailableReason || aliasFor(stop, query);
  return (
    <CommandItem
      value={stop.stop_id}
      disabled={off}
      {...(off ? {} : ahead(stop))}
      onSelect={() => { if (!off) onSelect(stop); }}
      // Hundreds of rows, few on screen: the rest aren't laid out. The margin clears the search box stuck above them.
      className="min-h-15 cursor-pointer scroll-mt-28 scroll-mb-2 gap-3 rounded-2xl px-2 py-2.5 active:bg-accent [contain-intrinsic-size:auto_60px] [content-visibility:auto] data-[disabled=true]:opacity-100 data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [&>svg:last-child]:hidden"
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className={cn('truncate text-[15px] leading-tight font-medium', off && 'text-muted-foreground line-through')}>
          <Matched name={stop.stop_name} query={off ? '' : query} />
        </span>
        {detail && (
          <span className="truncate text-[13px] leading-tight text-muted-foreground">
            <Matched name={detail} query={aliasFor(stop, query) ? query : ''} />
          </span>
        )}
        <LineBars stopId={stop.stop_id} className={cn(off && 'opacity-35')} />
      </div>
      {away && <span className="ml-auto shrink-0 text-[13px] text-muted-foreground tabular-nums">{away}</span>}
    </CommandItem>
  );
});

/** A name with the part that matches what's typed in bold */
function Matched({ name, query }: { name: string; query: string }) {
  const match = matchIn(name, query);
  if (!match) return name;
  const [start, end] = match;
  return (
    <>
      <span className="font-normal">{name.slice(0, start)}</span>
      <mark className="bg-transparent font-bold text-foreground">{name.slice(start, end)}</mark>
      <span className="font-normal">{name.slice(end)}</span>
    </>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-background px-1 font-mono text-[10px] font-medium">
      {children}
    </kbd>
  );
}
