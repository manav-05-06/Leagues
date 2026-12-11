import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useStandings, useLiveWindowMatches, useLeagueSeason } from '../hooks/useMatches';
import userEvent from '@testing-library/user-event';
import { useAppStore } from '../store';
import LeagueTable from './LeagueTable.jsx';

vi.mock('../hooks/useMatches', () => ({
  useStandings: vi.fn(),
  useLiveWindowMatches: vi.fn(),
  useLeagueLeaders: vi.fn(),
  useLeagueExtraLeaders: vi.fn(),
  useLeagueSeason: vi.fn(),
  useHeadToHeadResults: vi.fn(() => null),
}));

const team = (id, rank, pts, gf, ga, note = null) => ({
  id, rank, team: { id, name: `Club ${id}`, shortName: id }, note: note ? { description: note } : null,
  stats: { played: '15', wins: '9', draws: '3', losses: '3', goalsFor: String(gf), goalsAgainst: String(ga), goalDiff: String(gf - ga), points: String(pts) },
});
const standings = { leagueName: 'LaLiga', groups: [{ groupName: 'LaLiga', entries: [
  team('A', 1, 30, 30, 10, 'Champions League'), team('B', 2, 29, 25, 12, 'Champions League'), team('C', 3, 20, 18, 18),
] }] };
const kickoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const game = (hs, as) => ({
  id: 'm1', leagueSlug: 'esp.1', seasonYear: 2026, status: 'live', statusDetail: "61'", kickoff,
  homeTeamId: 'A', awayTeamId: 'B', homeTeam: { name: 'Club A', abbr: 'A' }, awayTeam: { name: 'Club B', abbr: 'B' },
  score: { home: String(hs), away: String(as) },
});

const clubsInOrder = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getByRole('rowheader').textContent);
const show = () => render(<MemoryRouter><LeagueTable /></MemoryRouter>);

beforeEach(() => {
  sessionStorage.clear();
  useAppStore.setState({ selectedLeague: 'esp.1', selectedSeason: '2026' });
  useStandings.mockReturnValue({ data: standings, isLoading: false, error: null, refetch: vi.fn(), isFetching: false });
});

describe('LeagueTable live', () => {
  it('shows the official table when nothing is on', () => {
    useLiveWindowMatches.mockReturnValue({ data: { matches: [] } });
    show();
    expect(clubsInOrder()[0]).toContain('Club A');
    expect(screen.queryByText(/as it stands/)).not.toBeInTheDocument();
  });

  it('adds the live score, moves the teams and keeps updating as goals go in', () => {
    useLiveWindowMatches.mockReturnValue({ data: { matches: [game(0, 0)] } });
    const { rerender } = show();
    expect(screen.getByText(/Live · as it stands/)).toBeInTheDocument();
    // 0-0: both draw, A stays top.
    expect(clubsInOrder()[0]).toContain('Club A');

    // B scores twice away: B goes top, A drops; points and chips follow.
    useLiveWindowMatches.mockReturnValue({ data: { matches: [game(0, 2)] } });
    rerender(<MemoryRouter><LeagueTable /></MemoryRouter>);
    const order = clubsInOrder();
    expect(order[0]).toContain('Club B');
    expect(order[1]).toContain('Club A');
    const rowB = screen.getAllByRole('row')[1];
    expect(within(rowB).getByLabelText('up 1 from 2')).toBeInTheDocument();
    expect(within(rowB).getByRole('link', { name: /Live: 2–0 at A, 61'/ })).toBeInTheDocument();
    expect(rowB.lastElementChild).toHaveTextContent('32');
    // The Champions League zone colour stays on the top two places.
    expect(rowB).toHaveClass('tone-good-1');
  });

  it('keeps the table on screen when a background refresh fails', () => {
    useLiveWindowMatches.mockReturnValue({ data: { matches: [game(0, 2)] } });
    useStandings.mockReturnValue({ data: standings, isLoading: false, error: new Error('offline'), refetch: vi.fn(), isFetching: false });
    show();
    expect(clubsInOrder()[0]).toContain('Club B');
    expect(screen.queryByText(/Couldn.t load this table/)).not.toBeInTheDocument();
  });

  it('says when the live scores in it may be behind', () => {
    useLiveWindowMatches.mockReturnValue({ data: { matches: [game(0, 2)] }, delayed: true });
    show();
    expect(screen.getByRole('status')).toHaveTextContent(/Scores may be a little behind/);
    // Not while nothing is live (the official table isn't affected).
    useLiveWindowMatches.mockReturnValue({ data: { matches: [] }, delayed: true });
    show();
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('shows the error when the first load fails', () => {
    useLiveWindowMatches.mockReturnValue({ data: { matches: [] } });
    useStandings.mockReturnValue({ data: undefined, isLoading: false, error: new Error('offline'), refetch: vi.fn(), isFetching: false });
    show();
    expect(screen.getByText(/Couldn.t load this table/)).toBeInTheDocument();
  });
});

const result = (id, home, away, hs, as, day, status = 'finished') => ({
  id, status, kickoff: `2026-${day}T15:00:00Z`, leagueSlug: 'esp.1',
  score: status === 'finished' ? { home: String(hs), away: String(as) } : null,
  homeTeam: { id: home, name: `Club ${home}`, abbr: home, logo: null }, awayTeam: { id: away, name: `Club ${away}`, abbr: away, logo: null },
});

describe('LeagueTable form, next game and home/away', () => {
  beforeEach(() => {
    useLiveWindowMatches.mockReturnValue({ data: { matches: [] } });
    useLeagueSeason.mockReturnValue({ data: { matches: [
      result('r1', 'A', 'B', 2, 0, '09-01'), result('r2', 'C', 'A', 1, 1, '09-08'), result('r3', 'B', 'C', 3, 0, '09-15'),
      result('n1', 'B', 'A', null, null, '12-30', 'upcoming'),
    ] } });
    useAppStore.setState({ followedTeams: [{ id: 'C', name: 'Club C' }] });
  });

  it('shows each team\'s form and next game, and marks teams you follow', () => {
    show();
    const rowA = screen.getAllByRole('row').find((r) => within(r).queryByRole('rowheader')?.textContent.includes('Club A'));
    expect(within(rowA).getByRole('link', { name: 'Won 2–0 v Club B' }).getAttribute('href')).toBe('/match/r1');
    expect(within(rowA).getByRole('link', { name: 'Drew 1–1 at Club C' })).toBeTruthy();
    expect(within(rowA).getByRole('link', { name: /^Next: at Club B/ })).toBeTruthy();
    const rowC = screen.getAllByRole('row').find((r) => within(r).queryByRole('rowheader')?.textContent.includes('Club C'));
    expect(rowC.className).toContain('is-followed');
    expect(within(rowC).getByLabelText('You follow this team')).toBeTruthy();
  });

  it('switches to a home-games table', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Home' }));
    expect(screen.getByRole('button', { name: 'Home' }).getAttribute('aria-pressed')).toBe('true');
    // Home games only: A beat B (3 pts), B beat C (3 pts), C drew with A (1 pt).
    expect(clubsInOrder()).toEqual(['Club BB', 'Club AA', 'Club CC']);
    // ESPN's list has 2 games a team, the table says 15: flagged.
    expect(screen.getByText(/a game or two may be missing/)).toBeTruthy();
  });
});
