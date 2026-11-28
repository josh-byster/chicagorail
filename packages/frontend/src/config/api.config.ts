/**
 * API configuration constants
 */

export const API_CONFIG = {
  /**
   * Origin of the v1 API (paths start with /v1). Override with VITE_API_ORIGIN,
   * e.g. http://localhost:3000 for a local server.
   */
  origin: import.meta.env.VITE_API_ORIGIN || 'https://next-api.chicagorail.app',

  defaults: {
    departuresLimit: 100,
    tripsLimit: 10,
  },

  timeout: 30_000, // 30 seconds
} as const;
