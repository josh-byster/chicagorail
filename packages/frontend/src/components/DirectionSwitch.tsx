import { cn } from '@/lib/utils';
import { SegmentThumb } from './SegmentThumb';

/** To downtown / From downtown, each with how many trains it holds */
export function DirectionSwitch({
  inbound,
  onChange,
  counts,
  className,
}: {
  inbound: boolean;
  onChange: (inbound: boolean) => void;
  counts?: { inbound: number; outbound: number };
  className?: string;
}) {
  const tabs = [
    { on: true, label: 'To downtown', n: counts?.inbound },
    { on: false, label: 'From downtown', n: counts?.outbound },
  ];
  return (
    <div className={cn('relative grid grid-cols-2 gap-1 rounded-xl bg-muted p-1', className)} role="tablist">
      <SegmentThumb className="rounded-lg bg-background shadow-sm dark:bg-input/50" />
      {tabs.map((tab) => (
        <button
          key={tab.label}
          type="button"
          role="tab"
          aria-selected={inbound === tab.on}
          onClick={() => onChange(tab.on)}
          className={cn(
            'relative flex h-9 items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-colors',
            inbound === tab.on ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {tab.label}
          {tab.n !== undefined && <span className="text-muted-foreground tabular-nums">{tab.n}</span>}
        </button>
      ))}
    </div>
  );
}
