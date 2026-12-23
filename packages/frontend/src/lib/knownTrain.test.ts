import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { knownTrain } from './knownTrain';

const route = { route_id: 'BNSF' };
const board = { rows: [{ tripId: 'T1', route, place: 'Aurora' }] };
const trips = { trips: [{ trip_id: 'T1', route, trip_headsign: 'Aurora', train_number: '1299' }] };

describe('knownTrain', () => {
  it('knows nothing of a train no list has shown', () => {
    expect(knownTrain(new QueryClient(), 'T1')).toBeNull();
  });

  it('says what a board said, without a number', () => {
    const client = new QueryClient();
    client.setQueryData(['board', 'CUS', '2026-11-27', undefined], board);
    expect(knownTrain(client, 'T1')).toEqual({ route, goingTo: 'Aurora', number: null });
    expect(knownTrain(client, 'T2')).toBeNull();
  });

  it('prefers the lists that know its number', () => {
    const client = new QueryClient();
    client.setQueryData(['board', 'CUS', '2026-11-27', undefined], board);
    client.setQueryData(['direct-trips', 'CUS', 'AURORA', '2026-11-27'], trips);
    expect(knownTrain(client, 'T1')?.number).toBe('1299');
  });
});
