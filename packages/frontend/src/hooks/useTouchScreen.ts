import { useSyncExternalStore } from 'react';

const coarse = '(pointer: coarse)';

/** Whether the main pointer is a finger */
export function useTouchScreen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const mq = window.matchMedia(coarse);
      mq.addEventListener('change', listener);
      return () => mq.removeEventListener('change', listener);
    },
    () => window.matchMedia(coarse).matches
  );
}
