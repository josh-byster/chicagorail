/**
 * Test data factories
 *
 * Create consistent mock data for tests with sensible defaults.
 * All factories accept partial overrides for flexibility.
 */

import type { Route, Stop } from '@/types/transit';

/**
 * Create a mock Route with defaults
 */
export function createMockRoute(overrides: Partial<Route> = {}): Route {
  return {
    route_id: 'TEST-ROUTE',
    route_short_name: 'TEST',
    route_long_name: 'Test Route Line',
    route_color: '005DAA',
    route_text_color: 'FFFFFF',
    ...overrides,
  };
}

/**
 * Create a mock Stop with defaults
 */
export function createMockStop(overrides: Partial<Stop> = {}): Stop {
  return {
    stop_id: 'TEST-STOP',
    stop_name: 'Test Station',
    stop_desc: '',
    also_known_as: [],
    ...overrides,
  };
}
