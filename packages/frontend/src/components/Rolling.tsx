import { Ticker } from './Ticker';

/** A Ticker read as one word: its characters are boxes of their own, so "28" would be read "2 8" */
export function Rolling({ children, className }: { children: string; className?: string }) {
  return (
    <span role="img" aria-label={children} className={className}>
      <Ticker>{children}</Ticker>
    </span>
  );
}
