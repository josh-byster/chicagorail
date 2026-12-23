/**
 * Application entry point
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppProviders } from '@/app/providers';
import { mapChosen } from '@/lib/mapChoice';
import { syncThemeWithSystem } from '@/lib/theme';
import { loadAhead } from '@/map/load';
import App from './App';
import './index.css';

syncThemeWithSystem();
if (mapChosen()) loadAhead(document.documentElement.classList.contains('dark') ? 'dark' : 'light');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </StrictMode>
);
