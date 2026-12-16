import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { renderWithApp } from '../test/render.jsx';
import { useAppStore } from '../store.js';
import PlayerSearch from './PlayerSearch.jsx';

const api = vi.hoisted(() => ({
  searchPlayers: vi.fn(),
  fetchPlayerPhoto: vi.fn(async () => ''),
}));
vi.mock('../api.js', async (importOriginal) => ({ ...(await importOriginal()), ...api }));

const result = (id, name, team, leagueSlug, league) => ({ id, name, team, leagueSlug, league, photo: '' });

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
  api.searchPlayers.mockReset();
  api.searchPlayers.mockResolvedValue([
    result('257007', 'Catraio', 'CD Primeiro de Agosto', 'caf.champions', 'CAF Champions League'),
    result('11066', 'Zinedine Zidane', 'Real Madrid', 'esp.1', 'LALIGA'),
    result('231388', 'Enzo Zidane', 'Fuenlabrada', 'esp.super_cup', 'Spanish Supercopa'),
  ]);
});

function Where() {
  const { search } = useLocation();
  return <output data-testid="search">{search}</output>;
}

describe('Players page', () => {
  it('puts matching names first, keeps the search in the URL, Enter opens the top one', async () => {
    const user = userEvent.setup();
    const onPlayerSelect = vi.fn();
    renderWithApp(<><PlayerSearch onPlayerSelect={onPlayerSelect} /><Where /></>, { route: '/players' });

    await user.type(screen.getByRole('searchbox', { name: 'Search players' }), 'zidane');
    expect(await screen.findByRole('heading', { name: '3 players' })).toBeTruthy();
    const names = screen.getAllByRole('button').map((b) => b.textContent).filter((t) => /Zidane|Catraio/.test(t));
    expect(names[0]).toMatch(/Zinedine Zidane/);
    expect(names[2]).toMatch(/Catraio/);
    // A cup is not shown as the player's league.
    expect(screen.getByText('Real Madrid · LALIGA')).toBeTruthy();
    expect(screen.getByText('Fuenlabrada')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Compare Zinedine Zidane' }).getAttribute('href')).toBe('/players/compare?a=11066%7E%7Eesp.1');
    // The router updates the URL as a transition: it can land just after the results.
    await waitFor(() => expect(screen.getByTestId('search').textContent).toBe('?q=zidane'));

    await user.keyboard('{Enter}');
    expect(onPlayerSelect).toHaveBeenCalledWith('11066', null, 'esp.1');
  });

  it('opens on the search in the URL', async () => {
    renderWithApp(<PlayerSearch onPlayerSelect={() => {}} />, { route: '/players?q=zidane' });
    expect(screen.getByRole('searchbox', { name: 'Search players' }).value).toBe('zidane');
    expect(await screen.findByRole('heading', { name: '3 players' })).toBeTruthy();
    expect(api.searchPlayers).toHaveBeenCalledWith('zidane');
  });

  it('before a search: recently viewed, stars and legends open the card', async () => {
    const user = userEvent.setup();
    const onPlayerSelect = vi.fn();
    useAppStore.setState({ recentPlayers: [{ id: '280555', name: 'Bukayo Saka', team: 'Arsenal', pos: 'FWD', retired: false, leagueSlug: 'eng.1' }] });
    renderWithApp(<PlayerSearch onPlayerSelect={onPlayerSelect} />, { route: '/players' });

    const recent = screen.getByRole('region', { name: 'Recently viewed' });
    expect(within(recent).getByText('FWD · Arsenal')).toBeTruthy();
    await user.click(within(recent).getByRole('button', { name: /Bukayo Saka/ }));
    expect(onPlayerSelect).toHaveBeenLastCalledWith('280555', null, 'eng.1');

    const legends = screen.getByRole('region', { name: 'Legends' });
    await user.click(within(legends).getByRole('button', { name: /Zinedine Zidane/ }));
    expect(onPlayerSelect).toHaveBeenLastCalledWith('11066', null, 'all');
    expect(within(screen.getByRole('region', { name: 'Stars' })).getByRole('button', { name: /Erling Haaland/ })).toBeTruthy();

    await user.click(within(recent).getByRole('button', { name: 'Clear' }));
    expect(screen.queryByRole('region', { name: 'Recently viewed' })).toBeNull();
    expect(api.searchPlayers).not.toHaveBeenCalled();
  });
});
