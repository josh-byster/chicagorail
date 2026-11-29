/**
 * Station search modal
 *
 * A command palette that can be opened from anywhere (header, trip planner,
 * departures board). Selecting a station writes it to the `from` or `to` URL
 * param and returns to the results view.
 */

import { useCallback, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { Command as CommandPrimitive } from 'cmdk';
import { api } from '@/lib/api';
import { useTripParams } from '@/hooks/useTripParams';
import { cn } from '@/lib/utils';
import { MapPin, Search, X } from 'lucide-react';
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from '@/components/ui/command';
import { useStationSearch } from '@/hooks/useStations';
import {
  StationPickerContext,
  type OpenPicker,
  type StationField,
} from '@/hooks/useStationPicker';
import { useRecentStops } from '@/hooks/useRecent';
import { APP_CONFIG } from '@/config';
import type { Stop } from '@/types/transit';

export function StationPickerProvider({ children }: { children: React.ReactNode }) {
  const [field, setField] = useState<StationField | null>(null);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { addRecentStop } = useRecentStops();

  const open = useCallback<OpenPicker>((next) => {
    setQuery('');
    setField(next);
  }, []);

  const close = useCallback(() => setField(null), []);

  const handleSelect = useCallback(
    (stop: Stop) => {
      if (!field) return;
      addRecentStop(stop);

      const params = new URLSearchParams(searchParams);
      params.set(field, stop.stop_id);
      params.delete('route');

      close();
      navigate({ pathname: '/', search: params.toString() }, { viewTransition: true });
    },
    [field, addRecentStop, searchParams, navigate, close]
  );

  const label = field === 'to' ? 'Search for a destination' : 'Search for a station';

  return (
    <StationPickerContext.Provider value={open}>
      {children}
      <Dialog.Root open={field !== null} onOpenChange={(next) => !next && close()}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
          <Dialog.Content
            aria-label={label}
            aria-describedby={undefined}
            className="fixed inset-x-0 top-[12vh] z-50 mx-auto flex max-h-[72vh] w-[calc(100%-2rem)] max-w-lg flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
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
  /** `inline`: the field itself turns into the search, with results right under it */
  variant?: 'dialog' | 'inline';
  /** Shown above the input in the inline variant, like the field it replaces */
  label?: string;
  icon?: React.ReactNode;
}

/** Station search: the ⌘K dialog's body, or inline in place of a From / To field */
export function StationSearch({
  field,
  query,
  onQueryChange,
  onSelect,
  onClose,
  variant = 'dialog',
  label,
  icon,
}: StationSearchProps) {
  const inline = variant === 'inline';
  const { fromId, toId, dateString } = useTripParams();
  const fixedId = field === 'to' ? fromId : toId;
  const connections = useQuery({
    queryKey: ['stop-connections', fixedId, field, dateString],
    queryFn: ({ signal }) => api.getStopConnections(fixedId!, field, dateString, { signal }),
    enabled: !!fixedId,
    staleTime: 60_000,
  });
  const { data: stops, isLoading, error } = useStationSearch(fixedId && !connections.isError ? '' : query);
  const { data: recentStops } = useRecentStops();
  const hasQuery = query.trim().length >= APP_CONFIG.search.minQueryLength;
  const eligibleIds = new Set(connections.data?.eligibleStopIds);
  const matching = connections.data?.stops.filter(stop =>
    stop.stop_name.toLowerCase().includes(query.trim().toLowerCase())
  ) ?? [];
  const available = matching.filter(stop => eligibleIds.has(stop.stop_id));
  const unavailable = matching.filter(stop => !eligibleIds.has(stop.stop_id));
  const groupClass = 'px-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground';

  return (
    <Command className={cn('rounded-none bg-transparent focus-within:ring-0', inline && 'overflow-visible')} shouldFilter={false}>
      {inline ? (
        <div className="sticky top-[57px] z-[5] -mx-1 -mt-1 bg-card px-1 pt-1 pb-2">
        <div className="flex h-16 items-center gap-3.5 rounded-xl border border-ring bg-background pr-2 pl-4 shadow-xs ring-[3px] ring-ring/30 dark:bg-input/30">
          {icon ?? <Search className="size-5 shrink-0 text-muted-foreground" />}
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            {label && <span className="text-xs font-medium text-muted-foreground">{label}</span>}
            <CommandPrimitive.Input
              autoFocus
              value={query}
              onValueChange={onQueryChange}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onClose();
                }
              }}
              placeholder="Search stations"
              aria-label={label ? `${label}: search stations` : 'Search stations'}
              className="min-w-0 bg-transparent text-base font-medium outline-none placeholder:text-muted-foreground"
            />
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cancel"
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
        </div>
      ) : (
        <div className="flex h-12 items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <CommandPrimitive.Input
          autoFocus
          value={query}
          onValueChange={onQueryChange}
          placeholder="Search stations"
          aria-label="Search stations"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close search"
          className="ml-auto flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      )}

      {connections.data && !inline && (
        <p className="border-b bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
          Direct trains {field === 'to' ? 'from' : 'to'}{' '}
          <strong className="font-medium text-foreground">{connections.data.stop.stop_name}</strong>
          {' · '}{dateString}. Availability covers the whole day.
        </p>
      )}
      <CommandList className={cn('max-h-none flex-1 py-2', inline ? '-mx-2 mt-1 overflow-visible' : 'overflow-y-auto')}>
        {fixedId && connections.isPending && (
          <p role="status" className="px-4 py-6 text-center text-sm text-muted-foreground">Checking direct connections…</p>
        )}
        {fixedId && connections.isError && (
          <div role="status" className="flex flex-col gap-2 px-4 py-3 text-sm text-muted-foreground">
            <p>Couldn’t check connections. You can still search all stations.</p>
            <button type="button" onClick={() => connections.refetch()} className="self-start underline underline-offset-4">Try again</button>
          </div>
        )}
        {connections.data ? (
          <>
            {available.length > 0 && (
              <CommandGroup heading="Direct connections" className={groupClass}>
                {available.map(stop => <StationRow key={stop.stop_id} stop={stop} onSelect={onSelect} />)}
              </CommandGroup>
            )}
            {available.length === 0 && (
              <p role="status" className="px-4 py-3 text-sm text-muted-foreground">
                {query.trim() ? 'No matching direct connections.' : 'No direct trains on this date. Try another date.'}
              </p>
            )}
            {unavailable.length > 0 && (!inline || query.trim()) && (
              <CommandGroup heading={inline ? 'No direct train' : 'Unavailable for this trip'} className={groupClass}>
                {unavailable.map(stop => (
                  <StationRow key={stop.stop_id} stop={stop} onSelect={onSelect}
                    unavailableReason={inline ? '' : stop.stop_id === fixedId ? 'Same station' : 'No direct train on this date'} unavailable />
                ))}
              </CommandGroup>
            )}
          </>
        ) : (!fixedId || connections.isError) && (
          <>
            {hasQuery && isLoading && <p role="status" className="px-4 py-6 text-sm text-muted-foreground">Searching stations…</p>}
            {hasQuery && error && <p role="status" className="px-4 py-6 text-sm text-destructive">Search failed. Please try again.</p>}
            {hasQuery && !error && !isLoading && (
              <CommandGroup heading="Stations" className={groupClass}>
                {stops.map(stop => <StationRow key={stop.stop_id} stop={stop} onSelect={onSelect} />)}
                {stops.length === 0 && <CommandEmpty>No stations found.</CommandEmpty>}
              </CommandGroup>
            )}
            {!hasQuery && recentStops.length > 0 && (
              <CommandGroup heading="Recent" className={groupClass}>
                {recentStops.map(stop => <StationRow key={stop.stop_id} stop={stop} onSelect={onSelect} />)}
              </CommandGroup>
            )}
            {!hasQuery && recentStops.length === 0 && (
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

function StationRow({ stop, onSelect, unavailableReason, unavailable }: {
  stop: Stop;
  onSelect: (stop: Stop) => void;
  unavailableReason?: string;
  unavailable?: boolean;
}) {
  const off = unavailable || !!unavailableReason;
  return (
    <CommandItem
      value={stop.stop_id}
      disabled={off}
      onSelect={() => { if (!off) onSelect(stop); }}
      className="cursor-pointer gap-3 rounded-md px-2 py-2 data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground data-[disabled=true]:opacity-100"
    >
      <MapPin className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className={cn('truncate text-sm font-medium', off && 'text-muted-foreground line-through')}>{stop.stop_name}</span>
        {(unavailableReason || stop.stop_desc) && (
          <span className="text-xs text-muted-foreground">{unavailableReason || stop.stop_desc}</span>
        )}
      </div>
    </CommandItem>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-background px-1 font-mono text-[10px] font-medium">
      {children}
    </kbd>
  );
}
