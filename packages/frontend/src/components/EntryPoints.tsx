import { Radio, Search } from 'lucide-react';
import type { EntryPoint } from '@/lib/links';
import { Button } from './ui/button';

interface EntryPointsProps {
  running: number;
  onEnter: (entry: EntryPoint) => void;
}

export function EntryPoints({ running, onEnter }: EntryPointsProps) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-x-2">
      <Button variant="ghost" size="lg" onClick={() => onEnter('station')}>
        <Search data-icon="inline-start" /> Station lookup
      </Button>
      {running > 0 && (
        <Button variant="ghost" size="lg" onClick={() => onEnter('live')}>
          <Radio data-icon="inline-start" /> Live trains
          <span className="sr-only">{running}</span>
        </Button>
      )}
    </div>
  );
}
