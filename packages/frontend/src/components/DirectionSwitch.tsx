import { cn } from '@/lib/utils';

/** Inbound (toward downtown) and Outbound, each with how many trains it holds */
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
    { on: true, label: 'Inbound', n: counts?.inbound },
    { on: false, label: 'Outbound', n: counts?.outbound },
  ];
  return (
    <div className={cn('flex flex-wrap gap-x-5', className)} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.label}
          type="button"
          role="tab"
          aria-selected={inbound === tab.on}
          onClick={() => onChange(tab.on)}
          className={cn(
            'flex h-10 items-baseline gap-1.5 rounded-md text-lg font-semibold tracking-tight transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
            inbound === tab.on ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {tab.label}
          {tab.n !== undefined && (
            <span className="text-sm font-medium text-muted-foreground tabular-nums">{tab.n}</span>
          )}
        </button>
      ))}
    </div>
  );
}
