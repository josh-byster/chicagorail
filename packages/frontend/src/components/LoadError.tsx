/** Something that couldn't be fetched, wherever it would have been: what happened, and another go */

import { Button } from './ui/button';
import { Card } from './ui/card';

interface LoadErrorProps {
  message: string;
  /** Left out when asking again would only get the same answer */
  onRetry?: () => void;
  isRetrying?: boolean;
}

export function LoadError({ message, onRetry, isRetrying = false }: LoadErrorProps) {
  return (
    <Card role="alert" className="flex flex-col items-start gap-4 p-4 text-[15px] leading-relaxed">
      {message}
      {onRetry && (
        <Button variant="outline" size="lg" disabled={isRetrying} onClick={() => onRetry()}>
          {isRetrying ? 'Trying…' : 'Try again'}
        </Button>
      )}
    </Card>
  );
}
