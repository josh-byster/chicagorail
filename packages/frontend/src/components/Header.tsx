import { useEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Bookmark, Search, TrainFront } from 'lucide-react';
import { useStationPicker } from '@/hooks/useStationPicker';
import { cn } from '@/lib/utils';

export function Header() {
  const openPicker = useStationPicker();
  const { pathname } = useLocation();

  // ⌘K / Ctrl+K opens station search from anywhere
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        openPicker('from');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openPicker]);

  // The home page's map is its own header
  if (pathname === '/') return null;

  return (
    <header
      className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-lg supports-[backdrop-filter]:bg-background/70"
      role="banner"
    >
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <TrainFront className="size-4" />
          </span>
          <span className="text-sm font-semibold tracking-tight">Chicago Rail</span>
        </Link>

        <nav className="ml-auto flex items-center gap-2" aria-label="Main navigation">
          <button
            type="button"
            onClick={() => openPicker('from')}
            className="inline-flex h-8 items-center gap-2 rounded-md border bg-background px-2.5 text-sm text-muted-foreground shadow-xs transition-colors hover:bg-accent hover:text-accent-foreground sm:w-56 dark:bg-input/30"
          >
            <Search className="size-4" />
            <span className="hidden sm:inline">Search stations…</span>
            <span className="sr-only sm:hidden">Search stations</span>
            <kbd className="pointer-events-none ml-auto hidden h-5 items-center gap-0.5 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium select-none sm:inline-flex">
              <span className="text-xs">⌘</span>K
            </kbd>
          </button>
          <NavLink
            to="/saved"
            className={({ isActive }) =>
              cn(
                'inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground',
                isActive ? 'bg-accent text-accent-foreground' : 'text-muted-foreground'
              )
            }
          >
            <Bookmark className="size-4" />
            <span className="hidden sm:inline">Saved</span>
            <span className="sr-only sm:hidden">Saved</span>
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
