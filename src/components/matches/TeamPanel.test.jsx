import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp } from '../../test/render.jsx';
import { useAppStore } from '../../store.js';
import TeamPanel from './TeamPanel.jsx';

const api = vi.hoisted(() => ({ fetchFullTeamDetails: vi.fn(), fetchPlayerPhotos: vi.fn(async () => ({})) }));
vi.mock('../../api.js', async (importOriginal) => ({ ...(await importOriginal()), ...api }));

const ARS = { id: '359', displayName: 'Arsenal', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/359.png' };
const table = [
  ['382', 'Man City', 1, 40], ['359', 'Arsenal', 2, 36], ['364', 'Liverpool', 3, 33], ['363', 'Chelsea', 4, 30], ['367', 'Spurs', 5, 27],
].map(([id, name, rank, points]) => ({ team: { id, name, shortName: name }, rank, stats: { points, played: 15, wins: 11, draws: 3, losses: 1, goalDiff: '+20' } }));
vi.mock('../../hooks/useMatches.js', async (importOriginal) => ({
  ...(await importOriginal()),
  useStandings: () => ({ data: { leagueName: 'Premier League', groups: [{ entries: table }] } }),
  useHeadToHeadResults: () => null,
  useLiveWindowMatches: () => ({ data: undefined }),
}));

// One ESPN schedule event from Arsenal's side.
function event(id, date, opp, { home = true, state = 'pre', gf, ga } = {}) {
  const us = { id: '359', homeAway: home ? 'home' : 'away', team: ARS, score: gf == null ? undefined : { displayValue: String(gf) } };
  const them = { id: opp.id, homeAway: home ? 'away' : 'home', team: { id: opp.id, displayName: opp.name }, score: ga == null ? undefined : { displayValue: String(ga) } };
  return {
    id, date, league: { abbreviation: 'EPL', name: 'Premier League' },
    competitions: [{ competitors: [us, them], status: { type: { state, completed: state === 'post', shortDetail: state === 'post' ? 'FT' : '' } } }],
  };
}
const soon = (days) => new Date(Date.now() + days * 86400000).toISOString();
const details = () => ({
  team: { ...ARS, logos: [{ href: ARS.logo }], color: 'db0007', standingSummary: '2nd in English Premier League', recordSummary: '11-3-1' },
  leagueSlug: 'eng.1',
  schedule: {
    events: [
      event('9001', soon(2), { id: '349', name: 'AFC Bournemouth' }),
      event('9002', soon(9), { id: '363', name: 'Chelsea' }, { home: false }),
      event('8001', soon(-5), { id: '367', name: 'Spurs' }, { state: 'post', gf: 3, ga: 1 }),
      event('8002', soon(-12), { id: '364', name: 'Liverpool' }, { home: false, state: 'post', gf: 0, ga: 2 }),
      event('8003', soon(-19), { id: '361', name: 'Newcastle' }, { state: 'post', gf: 1, ga: 1 }),
    ],
  },
  squad: [
    { id: 'p1', name: 'Bukayo Saka', jersey: '7', pos: 'F', stats: { apps: 15, goals: 8, assists: 6, yellow: 1, red: 0 } },
    { id: 'p2', name: 'Kai Havertz', jersey: '29', pos: 'F', stats: { apps: 14, goals: 6, assists: 2, yellow: 0, red: 0 } },
  ],
});

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
  api.fetchFullTeamDetails.mockReset();
});

const panel = () => screen.findByRole('complementary', { name: 'Arsenal' });

describe('TeamPanel', () => {
  it('shows the team at a glance: next match, form, position, top players, fixtures and results', async () => {
    api.fetchFullTeamDetails.mockResolvedValue(details());
    renderWithApp(<TeamPanel team={{ id: '359', name: 'Arsenal', logo: null }} onClose={() => {}} />);
    const p = within(await panel());

    expect((await p.findByText('2nd in English Premier League')).closest('p')).toHaveTextContent('2nd in English Premier League · W-D-L 11-3-1');
    expect(api.fetchFullTeamDetails).toHaveBeenCalledWith('359');

    const next = p.getByRole('link', { name: /^Next match: Arsenal v AFC Bournemouth/ });
    expect(next).toHaveAttribute('href', '/match/9001/arsenal-vs-afc-bournemouth');
    expect(p.getByLabelText('Form, newest first: Win, Loss, Draw')).toBeInTheDocument();
    expect(p.getByText(/Last 3: 1W 1D 1L · scored 4, conceded 4/)).toBeInTheDocument();

    // League position: 2nd of 5, with its row marked.
    const pos = within(p.getByRole('region', { name: 'Premier League position' }));
    expect(pos.getByText('of 5')).toBeInTheDocument();
    expect(pos.getByRole('row', { current: true })).toHaveTextContent('Arsenal');
    expect(pos.getByRole('link', { name: 'Full table' })).toHaveAttribute('href', '/league/premier-league/table');

    expect(p.getByRole('button', { name: /Bukayo Saka 8 goals/ })).toBeInTheDocument();
    expect(p.getByRole('link', { name: /at Chelsea/ })).toHaveAttribute('href', '/match/9002/chelsea-vs-arsenal');
    expect(p.getByRole('link', { name: /Spurs.*3–1/ })).toBeInTheDocument();
    expect(p.getByRole('link', { name: /Team page/ })).toHaveAttribute('href', '/team/359/arsenal');
    expect(p.getByRole('button', { name: 'Follow' })).toBeInTheDocument();
  });

  it('opens a player card, folds and unfolds the details, and closes', async () => {
    api.fetchFullTeamDetails.mockResolvedValue(details());
    const onClose = vi.fn();
    renderWithApp(<TeamPanel team={{ id: '359', name: 'Arsenal' }} onClose={onClose} />);
    const p = within(await panel());

    const toggle = await p.findByRole('button', { name: 'More about Arsenal' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(p.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(p.getByRole('button', { name: /Bukayo Saka 8 goals/ }));
    expect(useAppStore.getState().selectedPlayer).toEqual({ id: 'p1', teamId: '359', leagueSlug: 'eng.1' });

    await userEvent.click(p.getByRole('button', { name: 'Close Arsenal and show all teams' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('says so when the details can’t be loaded, with a retry', async () => {
    api.fetchFullTeamDetails.mockRejectedValueOnce(new Error('ESPN API returned 503')).mockResolvedValueOnce(details());
    renderWithApp(<TeamPanel team={{ id: '359', name: 'Arsenal' }} onClose={() => {}} />);
    const p = within(await panel());
    expect(await p.findByText('Couldn’t load Arsenal’s details.')).toBeInTheDocument();
    await userEvent.click(p.getByRole('button', { name: 'Try again' }));
    expect(await p.findByText('2nd in English Premier League')).toBeInTheDocument();
  });
});
