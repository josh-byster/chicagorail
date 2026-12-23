/**
 * TanStack Query provider; lib/queries.ts says what's asked for and how fresh it is
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { isRefusal } from '@/shared/lib';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failures, error) => failures < 1 && !isRefusal(error),
      // Ask even when the browser says it's offline: waiting quietly for a connection reads as "no trains"
      networkMode: 'always',
      refetchOnReconnect: true,
      // A tab left for hours is out of date the moment it's looked at again
      refetchOnWindowFocus: true,
    },
  },
});

interface QueryProviderProps {
  children: ReactNode;
}

export function QueryProvider({ children }: QueryProviderProps) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
