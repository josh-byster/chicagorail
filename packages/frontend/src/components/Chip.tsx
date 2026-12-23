import { cn } from '@/lib/utils';

interface ChipProps extends React.ComponentProps<'button'> {
  selected?: boolean;
}

/** A toggle in a filter row, a pill that fills in when it's on. */
export function Chip({ selected = false, className, ...props }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        // Taller to the touch than it looks
        'pressable relative inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-medium whitespace-nowrap after:absolute after:-inset-y-1 after:inset-x-0 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        selected
          ? 'bg-primary text-primary-foreground'
          : 'bg-card text-muted-foreground hover:bg-accent hover:text-accent-foreground',
        className
      )}
      {...props}
    />
  );
}
