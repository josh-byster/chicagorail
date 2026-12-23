import { describe, expect, it } from 'vitest';
import { stateFor, type NavigationState } from './useSteps';

/** What the last of these queries remembers, each opened from the one before */
const walk = (...queries: string[]): NavigationState | null =>
  queries.slice(1).reduce<NavigationState | null>((state, query, i) => stateFor(queries[i], state, query), null);

describe('where Back goes', () => {
  it('to the train a station was opened from', () => {
    expect(walk('', '?view=live', '?view=live&train=T', '?from=A')?.steps).toBe(1);
  });

  it('past the search a station was found in', () => {
    expect(walk('', '?view=station', '?from=A')?.steps).toBe(2);
    expect(walk('', '?view=trip', '?from=A&view=trip', '?from=A&to=B')?.steps).toBe(3);
  });

  it('to the search before, while still searching', () => {
    expect(walk('', '?view=trip', '?from=A&view=trip')?.steps).toBe(1);
  });

  it('nowhere of ours, from a search that was itself opened from a link', () => {
    expect(walk('?view=station', '?from=A')?.steps).toBeUndefined();
  });
});
