/**
 * Application entry point
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppProviders } from '@/app/providers';
import { syncThemeWithSystem } from '@/lib/theme';
import App from './App';
import './index.css';

syncThemeWithSystem();
// iOS Safari applies :active (the pressed look) only once the page listens for touches
document.addEventListener('touchstart', () => {}, { passive: true });
// Home restores each screen's scroll position itself (lib/historyTrail)
history.scrollRestoration = 'manual';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </StrictMode>
);
