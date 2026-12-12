import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Routes, Route } from 'react-router-dom';
import { renderWithApp } from '../test/render.jsx';
import { useAppStore } from '../store.js';
import TeamPage from './TeamPage.jsx';

const api = vi.hoisted(() => ({
  fetchFullTeamDetails: vi.fn(),
  fetchPlayerPhotos: vi.fn(),
}));
vi.mock('../api.js', async (importOriginal) => ({ ...(await importOriginal()), ...api }));
vi.mock('../hooks/useMatches.js', async (importOriginal) => ({
  ...(await importOriginal()),
  useStandings: () => ({ data: null }),
  useLiveWindowMatches: () => ({ data: undefined }),
}));

const player = (id, name, jersey, pos, born, stats, extra = {}) => ({
  id, name, jersey, pos, born, age: String(2026 - born), nationality: 'England', flag: '', photo: '', stats, ...extra,
});
const squad = [
  player('1', 'David Raya', '1', 'G', 1995, { apps: 14, goals: 0, assists: 0 }, { nationality: 'Spain' }),
  player('2', 'Bukayo Saka', '7', 'F', 2001, { apps: 7, goals: 3, assists: 0 }),
  player('3', 'Kai Havertz', '29', 'F', 1999, { apps: 14, goals: 4, assists: 1 }, { nationality: 'Germany', injured: true }),
  player('4', 'Declan Rice', '41', 'M', 1999, { apps: 13, goals: 0, assists: 6 }),
];

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
  api.fetchFullTeamDetails.mockResolvedValue({
    team: { id: '359', displayName: 'Arsenal', logos: [], color: 'db0007' },
    leagueSlug: 'eng.1',
    schedule: { events: [] },
    squad,
  });
  api.fetchPlayerPhotos.mockReset();
  api.fetchPlayerPhotos.mockResolvedValue({ 'Bukayo Saka|2001': 'saka.jpg', 'David Raya|1995': '' });
});

const renderTeam = () => renderWithApp(
  <Routes><Route path="/team/:id/:slug" element={<TeamPage onPlayerSelect={() => {}} />} /></Routes>,
  { route: '/team/359/arsenal' },
);

describe('Team page squad', () => {
  it('shows every player with a photo from one batched lookup, the squad at a glance, and sorts it', async () => {
    const user = userEvent.setup();
    renderTeam();
    const squadBox = (await screen.findByRole('heading', { name: 'Squad' })).closest('section');
    expect(squadBox.querySelector(".tp-squad-facts").textContent).toMatch(/^4 players · average age 27\.5 · 3 nationalities · 1 injured · apps and goals are Premier League only/);

    // One lookup for the whole squad (the leaders list shares it).
    const saka = within(squadBox).getByRole('button', { name: /Bukayo Saka/ });
    await vi.waitFor(() => expect(saka.querySelector('img')?.getAttribute('src')).toBe('saka.jpg'));
    expect(api.fetchPlayerPhotos).toHaveBeenCalledTimes(1);
    expect(api.fetchPlayerPhotos.mock.calls[0][0].map((p) => p.name).sort()).toEqual(['Bukayo Saka', 'David Raya', 'Declan Rice', 'Kai Havertz']);
    expect(within(saka).getByLabelText('Shirt 7')).toBeTruthy();

    await user.click(within(squadBox).getByRole('button', { name: 'Goals' }));
    const names = within(squadBox).getAllByRole('listitem').map((li) => li.querySelector('.tp-player-text').textContent);
    expect(names).toEqual(['Kai Havertz', 'Bukayo Saka', 'David Raya', 'Declan Rice']);
  });
});
