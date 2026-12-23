import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createMockRoute } from '@/test/utils/factories';
import { knownTrain } from './knownTrain';

const route = createMockRoute();
const name = { number: '1260', route, headsign: 'Chicago Union Station' };

describe('knownTrain', () => {
  it.each([
    ['the live trains', ['running-trains', 'metra'], [{ trip_id: 'T1', train_number: '1260', route, headsign: name.headsign }]],
    ['a trip', ['direct-trips', 'A', 'B', '2026-12-23'], { trips: [{ trip_id: 'T1', train_number: '1260', route, trip_headsign: name.headsign }] }],
    ['a trip under way', ['direct-trips-underway', 'A', 'B'], { trips: [{ trip_id: 'T1', train_number: '1260', route, trip_headsign: name.headsign }] }],
    ['a station', ['board', 'A', '2026-12-23', undefined], { rows: [{ tripId: 'T1', trainNumber: '1260', route, place: name.headsign }] }],
  ])('names a train from %s, and no other', (_, key, data) => {
    const client = new QueryClient();
    client.setQueryData(key, data);
    expect(knownTrain(client, 'T1')).toEqual(name);
    expect(knownTrain(client, 'T2')).toBeNull();
  });
});
