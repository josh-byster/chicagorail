/** What floats over the map besides the panel: the name, the tool rail, and the button that puts the panel away */

import { NavLink } from 'react-router-dom';
import { Bookmark, ChevronLeft, ChevronRight, Map as MapIcon, Moon, Sun } from 'lucide-react';
import { setDark, useDark } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { Logo } from './Logo';

const tool =
  'flex size-11 items-center justify-center outline-none transition-colors hover:bg-foreground/10 focus-visible:bg-foreground/15';

export function MapTools({ onHideMap, className }: { onHideMap: () => void; className?: string }) {
  const dark = useDark();
  const theme = dark ? 'Light mode' : 'Dark mode';
  return (
    <div className={cn('glass flex flex-col divide-y divide-border overflow-hidden rounded-full [&_svg]:size-[18px]', className)}>
      <NavLink to="/saved" aria-label="Saved trips" title="Saved trips" className={cn(tool, 'group')}>
        <Bookmark className="group-aria-[current=page]:fill-current" />
      </NavLink>
      <button type="button" onClick={() => setDark(!dark)} aria-label={theme} title={theme} className={tool}>
        {dark ? <Sun /> : <Moon />}
      </button>
      <button type="button" onClick={onHideMap} aria-label="Hide map" title="Hide map" className={tool}>
        <MapIcon />
      </button>
    </div>
  );
}

export function PanelToggle({ open, onToggle, className }: { open: boolean; onToggle: () => void; className?: string }) {
  const label = open ? 'Hide panel' : 'Show panel';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-expanded={open}
      title={label}
      className={cn('pressable glass flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50', className)}
    >
      {open ? <ChevronLeft className="size-5" /> : <ChevronRight className="size-5" />}
    </button>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2 text-xl font-bold tracking-tight', className)}>
      <Logo className="size-7" />
      Chicago Rail
    </span>
  );
}
