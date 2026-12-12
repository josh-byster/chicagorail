/**
 * Access to the app-wide station search modal
 */

import { createContext, useContext } from 'react';
import type { StationField } from '@/lib/homeQuestion';

export type { StationField };

export type OpenPicker = (field: StationField) => void;

export const StationPickerContext = createContext<OpenPicker | null>(null);

export function useStationPicker(): OpenPicker {
  const open = useContext(StationPickerContext);
  if (!open) {
    throw new Error('useStationPicker must be used inside <StationPickerProvider>');
  }
  return open;
}
