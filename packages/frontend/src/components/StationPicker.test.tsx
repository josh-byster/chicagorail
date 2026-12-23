import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { render } from '@/test/utils/render';
import { api } from '@/lib/api';
import { StationPickerProvider } from './StationPicker';
import { TripFields } from './TripPlanner';
import { useHomeQuestion } from '@/hooks/useHomeQuestion';
import type { Stop } from '@/types/transit';

const northbrook: Stop = { stop_id: 'NB', stop_name: 'Northbrook', stop_desc: '', also_known_as: [] };
const union: Stop = { ...northbrook, stop_id: 'CUS', stop_name: 'Chicago Union Station' };
const aurora: Stop = { ...northbrook, stop_id: 'AURORA', stop_name: 'Aurora' };
function Planner() {
  const { question, dispatch } = useHomeQuestion();
  const location = useLocation();
  return <>
    <TripFields fromStop={question.from ? northbrook : null} toStop={question.to ? union : null}
      onClearFrom={() => dispatch({ type: 'clear', field: 'from' })} onClearTo={() => dispatch({ type: 'clear', field: 'to' })}
      onSwap={() => dispatch({ type: 'swap' })} />
    <output data-testid="url">{location.search}</output>
  </>;
}
const show = (url: string) => render(<StationPickerProvider><Planner /></StationPickerProvider>, { initialEntries: [url] });
beforeAll(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value); },
    removeItem: (key: string) => { stored.delete(key); },
    clear: () => stored.clear(),
  });
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.restoreAllMocks());
describe('station picker', () => {
  it('can clear the destination and retain the origin and date', async () => {
    show('/?from=NB&to=CUS&date=2026-09-20&route=MD-N');
    await userEvent.click(screen.getByRole('button', { name: 'Clear destination' }));
    expect(screen.getByTestId('url')).toHaveTextContent('?from=NB&date=2026-09-20');
  });
  it('can change the origin and retain the destination and date', async () => {
    vi.spyOn(api, 'getStations').mockResolvedValue([aurora, union, northbrook]);
    vi.spyOn(api, 'getReachable').mockResolvedValue({ stop: union, stopIds: ['NB', 'AURORA'] });
    show('/?from=NB&to=CUS&date=2026-09-20&route=MD-N');
    await userEvent.click(screen.getByRole('button', { name: 'From Northbrook' }));
    await userEvent.click(await screen.findByRole('option', { name: /^Aurora/ }));
    expect(screen.getByTestId('url')).toHaveTextContent('?from=AURORA&to=CUS&date=2026-09-20');
  });
  it('shows direct choices immediately, crosses out others, and skips them with the keyboard', async () => {
    vi.spyOn(api, 'getStations').mockResolvedValue([aurora, union, northbrook]);
    vi.spyOn(api, 'getReachable').mockResolvedValue({ stop: northbrook, stopIds: ['CUS'] });
    show('/?from=NB&date=2026-09-20');
    await userEvent.click(screen.getByRole('button', { name: /Anywhere/ }));
    expect(await screen.findByRole('option', { name: /Aurora/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Aurora')).toHaveClass('line-through');
    expect(screen.getByRole('option', { name: /Chicago Union/ })).toHaveAttribute('aria-disabled', 'false');
    await userEvent.type(screen.getByRole('combobox'), 'Chicago');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(screen.getByTestId('url')).toHaveTextContent('to=CUS'));
  });
  it('checks origins against the destination when it was selected first', async () => {
    vi.spyOn(api, 'getStations').mockResolvedValue([northbrook, union]);
    const check = vi.spyOn(api, 'getReachable').mockResolvedValue({ stop: union, stopIds: ['NB'] });
    show('/?to=CUS&date=2026-09-20');
    await userEvent.click(screen.getByRole('button', { name: /Choose a station/ }));
    expect(await screen.findByRole('option', { name: 'Northbrook' })).toHaveAttribute('aria-disabled', 'false');
    expect(check).toHaveBeenCalledWith('CUS', 'from', '2026-09-20', expect.anything());
  });
  it('finds a station by the name riders use, with the other station already chosen', async () => {
    const otc: Stop = { ...northbrook, stop_id: 'OTC', stop_name: 'Chicago OTC', also_known_as: ['Ogilvie'] };
    vi.spyOn(api, 'getStations').mockResolvedValue([otc, union, northbrook]);
    vi.spyOn(api, 'getReachable').mockResolvedValue({ stop: northbrook, stopIds: ['OTC', 'CUS'] });
    show('/?from=NB&date=2026-09-20');
    await userEvent.click(screen.getByRole('button', { name: /Anywhere/ }));
    await userEvent.type(await screen.findByRole('combobox'), 'ogilvie');
    expect(await screen.findByRole('option', { name: /Chicago OTC.*Ogilvie/ })).toHaveAttribute('aria-disabled', 'false');
    expect(screen.queryByRole('option', { name: /Union/ })).toBeNull();
  });
});
