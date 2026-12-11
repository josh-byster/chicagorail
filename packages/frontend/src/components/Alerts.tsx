/** What Metra says about its service, in its own words */

import { ChevronDown, TriangleAlert } from 'lucide-react';
import { Card } from '@/components/ui/card';
import type { Alert } from '@/types/transit';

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
    <Card className="gap-0 p-0">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium">
          <TriangleAlert className="size-4 text-muted-foreground" aria-hidden="true" />
          {alerts.length} {alerts.length === 1 ? 'alert' : 'alerts'}
          <ChevronDown className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <ul className="divide-y border-t">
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
