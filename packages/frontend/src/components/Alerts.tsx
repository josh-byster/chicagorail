/** What Metra says about its service, in its own words */

import { ChevronDown, TriangleAlert } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import { cn } from '@/lib/utils';
import type { Alert } from '@/types/transit';
import { RouteBadge } from './RouteBadge';

/** Something about this one train: said in full */
export function TrainAlerts({ alerts }: { alerts: Alert[] }) {
  return alerts.map((alert) => (
    <div key={alert.id} role="alert" className="flex gap-2.5 rounded-lg bg-warning/15 px-3.5 py-3 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
      <p className="min-w-0">{alert.text || alert.title}</p>
    </div>
  ));
}

/** A row whose train has something said about it; opening the train says what */
export function AlertMark({ alerts }: { alerts: Alert[] }) {
  if (alerts.length === 0) return null;
  const title = alerts.map((alert) => alert.title).join('\n');
  return (
    <span title={title} className="shrink-0 text-warning">
      <TriangleAlert className="size-4" aria-hidden="true" />
      <span className="sr-only">Alert: {title}</span>
    </span>
  );
}

/** About whole lines: out of the way until opened */
export function LineAlerts({ alerts }: { alerts: Alert[] }) {
  if (alerts.length === 0) return null;
  return (
    <Card className="gap-0 overflow-hidden p-0">
      <details className="group">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 rounded-2xl px-4 text-sm font-medium outline-none hover:bg-accent active:bg-accent focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          <TriangleAlert className="size-4 text-muted-foreground" aria-hidden="true" />
          {alerts.length} {alerts.length === 1 ? 'alert' : 'alerts'}
          <ChevronDown className="ml-auto size-4 text-muted-foreground transition-[rotate] duration-(--t-quick) group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <ul className="unfold divide-y border-t">
          {alerts.map((alert) => (
            <li key={alert.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
              <span className="font-medium">{alert.title}</span>
              <span className="text-muted-foreground">{alert.text}</span>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}

/** More lines than this and it's about the railroad in general, so they aren't listed */
const FEW_LINES = 4;

/**
 * Everything Metra, or CTA about the L, is saying, on the start page. Most of it is elevators and construction, so it
 * stays folded; trains not running as scheduled are counted on the outside. Nothing when there's nothing.
 * `plain`: a line among the others on a phone, rather than a card.
 */
export function ServiceAlerts({ agency, plain = false }: { agency: 'metra' | 'cta'; plain?: boolean }) {
  const { data: alerts = [] } = useQuery(queries.alerts(agency));
  if (alerts.length === 0) return null;
  const trains = alerts.filter((alert) => alert.aboutTrain).length;
  return (
    <Card className={cn('gap-0 overflow-hidden p-0', plain && '-mx-2 bg-transparent')}>
      <details className="group">
        <summary
          className={cn(
            'flex cursor-pointer list-none items-center rounded-2xl font-medium outline-none transition-colors hover:bg-accent active:bg-accent focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden',
            plain ? 'min-h-14 gap-3.5 px-2 text-base' : 'min-h-12 gap-2.5 px-4 text-sm'
          )}
        >
          <TriangleAlert
            className={cn('shrink-0', plain ? 'size-5' : 'size-4', trains > 0 ? 'text-warning' : 'text-muted-foreground')}
            aria-hidden="true"
          />
          {agency === 'cta' ? 'L alerts' : 'Metra alerts'}
          <span className="text-sm text-muted-foreground tabular-nums">{alerts.length}</span>
          <span className="ml-auto text-sm text-warning">
            {trains > 0 && `${trains} train ${trains === 1 ? 'change' : 'changes'}`}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-[rotate] duration-(--t-quick) group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <ul className="unfold divide-y border-t">
          {alerts.map((alert) => (
            <li key={alert.id} className={cn('flex flex-col gap-1.5 py-3.5 text-sm', plain ? 'px-2' : 'px-4')}>
              {(alert.aboutTrain || (alert.routes.length > 0 && alert.routes.length <= FEW_LINES)) && (
                <span className="flex flex-wrap items-center gap-1.5">
                  {alert.routes.length <= FEW_LINES &&
                    alert.routes.map((route) => <RouteBadge key={route.route_id} route={route} />)}
                  {alert.aboutTrain && <span className="text-xs font-semibold text-warning">Train change</span>}
                </span>
              )}
              <span className="font-medium">{alert.title}</span>
              {alert.text && <span className="text-muted-foreground">{alert.text}</span>}
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}
