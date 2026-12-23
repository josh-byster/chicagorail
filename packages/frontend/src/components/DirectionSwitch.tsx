import { cn } from '@/lib/utils';

/** Inbound (toward downtown) and Outbound, each with how many trains it holds; the thumb slides between them */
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
    <div
      className={cn('relative grid h-11 grid-cols-2 rounded-full bg-card p-1', className)}
      role="tablist"
      aria-label="Direction"
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        onChange(!inbound);
        event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[inbound ? 1 : 0]?.focus();
      }}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full bg-panel ring-1 ring-hairline transition-[translate] duration-(--t-move) ease-(--ease-move) motion-reduce:transition-none dark:bg-secondary',
          !inbound && 'translate-x-full'
        )}
      />
      {tabs.map((tab) => (
        <button
          key={tab.label}
          type="button"
          role="tab"
          aria-selected={inbound === tab.on}
          tabIndex={inbound === tab.on ? 0 : -1}
          onClick={() => onChange(tab.on)}
          className={cn(
            // Reaches past the thumb to a full touch target
            'relative flex items-center justify-center gap-1.5 rounded-full text-[15px] font-semibold transition-colors outline-none before:absolute before:inset-x-0 before:-inset-y-1 focus-visible:ring-[3px] focus-visible:ring-ring/50',
            inbound === tab.on ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {tab.label}
          {tab.n !== undefined && <span className="text-[13px] font-medium text-muted-foreground tabular-nums">{tab.n}</span>}
        </button>
      ))}
    </div>
  );
}
