import { cn } from '@/lib/utils';

interface ChipProps extends React.ComponentProps<'button'> {
  selected?: boolean;
}

/** A toggle in a filter row, styled like shadcn's outline toggle. */
export function Chip({ selected = false, className, ...props }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        'inline-flex h-8 items-center gap-2 rounded-md border px-3 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        selected
          ? 'border-primary bg-primary text-primary-foreground'
          : 'bg-background text-muted-foreground shadow-xs hover:bg-accent hover:text-accent-foreground dark:bg-input/30',
        className
      )}
      {...props}
    />
  );
}
