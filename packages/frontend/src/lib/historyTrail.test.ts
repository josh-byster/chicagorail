import { beforeEach, describe, expect, it } from 'vitest';
import { forget, normalUrl, previousIs, record, savedScroll, saveScroll } from './historyTrail';

describe('the history trail', () => {
  beforeEach(forget);

  it('spells a URL one way whatever the order of its parameters', () => {
    expect(normalUrl('/', '?to=CUS&from=NBROOK')).toBe(normalUrl('/', new URLSearchParams('from=NBROOK&to=CUS')));
    expect(normalUrl('/', '')).toBe('/');
  });

  it('knows which screen is just behind', () => {
    record(0, '/', 'PUSH');
    record(1, '/?from=OTC', 'PUSH');
    record(2, '/?from=OTC&train=1', 'PUSH');
    expect(previousIs('/?from=OTC', 2)).toBe(true);
    expect(previousIs('/', 2)).toBe(false);
    expect(previousIs('/', 0)).toBe(false);
  });

  it('forgets the entries a push leaves ahead, as the browser does', () => {
    record(0, '/', 'PUSH');
    record(1, '/?from=OTC', 'PUSH');
    saveScroll(1, 400);
    // Back to the start, then somewhere else: entry 1 is now /saved
    record(0, '/', 'POP');
    record(1, '/saved', 'PUSH');
    expect(previousIs('/?from=OTC', 2)).toBe(false);
    expect(savedScroll(1)).toBeUndefined();
  });

  it('keeps an entry’s scroll for coming back to it', () => {
    record(0, '/?from=OTC', 'PUSH');
    saveScroll(0, 640);
    record(1, '/?from=OTC&train=1', 'PUSH');
    record(0, '/?from=OTC', 'POP');
    expect(savedScroll(0)).toBe(640);
  });
});
