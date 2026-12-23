import { cn } from '@/lib/utils';

const glide = 'transition-[translate] duration-1000 ease-(--ease-move) motion-reduce:transition-none';

/** How far along its run a train is, 0..1; it glides on as that changes */
export function RunBar({
  fraction,
  color,
  running = true,
  className,
}: {
  fraction: number;
  color: string;
  /** Only a train on its way gets a dot */
  running?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('relative block h-1', className)} aria-hidden="true" data-progress={Math.round(fraction * 100)}>
      <span className="absolute inset-0 overflow-hidden rounded-full bg-foreground/12">
        <span
          className={cn('run-fill line-fill absolute inset-0 rounded-full', glide)}
          style={{ ['--line' as string]: color, translate: `${(fraction - 1) * 100}% 0` }}
        />
      </span>
      {/* As wide as the bar less the dot, so the dot stays on it at both ends */}
      {running && (
        <span className={cn('run-dot absolute inset-y-0 inset-x-[5px]', glide)} style={{ translate: `${fraction * 100}% 0` }}>
          <span className="absolute top-1/2 left-0 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground" />
        </span>
      )}
    </span>
  );
}
