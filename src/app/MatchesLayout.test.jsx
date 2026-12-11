import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp, makeMatch } from '../test/render.jsx';
import { useAppStore } from '../store.js';
import MatchesLayout from './MatchesLayout.jsx';

// The team panel loads the picked team's details: none here (no network in tests).
vi.mock('../api.js', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchFullTeamDetails: vi.fn(async () => null),
  fetchPlayerPhotos: vi.fn(async () => ({})),
}));

vi.mock('../hooks/useMatches.js', async (importOriginal) => ({
  ...(await importOriginal()),
  useDayStandings: () => ({}),
  useStandings: () => ({ data: undefined }),
  useHeadToHeadResults: () => null,
  useLiveWindowMatches: () => ({ data: undefined }),
}));

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
});

const props = (over = {}) => ({
  matches: [], loading: false, isPlaceholderData: false, isError: false, error: null,
  refetch: vi.fn(), failedLeagues: [], selectedLeague: 'all', selectedSeason: '2026',
  selectedDate: '2026-12-10', onDateChange: vi.fn(), onMatchSelect: vi.fn(), ...over,
});

describe('MatchesLayout when loading fails', () => {
  it('keeps the league chips and date strip, and shows why with a retry', async () => {
    const refetch = vi.fn();
    const error = Object.assign(new Error('The scores provider (ESPN) is refusing requests from your network for now. This usually clears in a few minutes.'), { blocked: true });
    renderWithApp(<MatchesLayout {...props({ isError: true, error, refetch })} />);
    expect(screen.getByText('Unable to load matches')).toBeInTheDocument();
    expect(screen.getByText(/refusing requests from your network/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Competition filter' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /La Liga/ })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Date navigation' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe('MatchesLayout when the scores may be behind', () => {
  it('shows a note with the last update time, above the list', () => {
    const at = new Date(2026, 11, 10, 21, 42).getTime();
    renderWithApp(<MatchesLayout {...props({ scoresBehind: true, scoresAt: at })} />);
    const note = screen.getByText(/Scores may be a little behind/).closest('[role="status"]');
    expect(note).toHaveTextContent(/Scores may be a little behind \(last updated 21:42\)/);
    expect(screen.getByRole('region', { name: 'Date navigation' })).toBeInTheDocument();
  });

  it('shows nothing when the scores are current', () => {
    renderWithApp(<MatchesLayout {...props()} />);
    expect(screen.queryByText(/Scores may be a little behind/)).not.toBeInTheDocument();
  });
});

describe('MatchesLayout team filter', () => {
  const leagueMatches = () => [
    makeMatch({ id: '1', status: 'finished', homeTeam: { id: '359', name: 'Arsenal' }, awayTeam: { id: '363', name: 'Chelsea' } }),
    makeMatch({ id: '2', status: 'upcoming', score: null, homeTeam: { id: '367', name: 'Tottenham Hotspur' }, awayTeam: { id: '359', name: 'Arsenal' } }),
    makeMatch({ id: '3', status: 'upcoming', score: null, homeTeam: { id: '368', name: 'Everton' }, awayTeam: { id: '363', name: 'Chelsea' } }),
  ];
  const leagueProps = () => props({ selectedLeague: 'eng.1', matches: leagueMatches() });
  const rowLabels = () => screen.getAllByRole('link')
    .filter((a) => a.classList.contains('match-row-overlay'))
    .map((a) => a.getAttribute('aria-label'));

  it('lists every team, and picking one shows only its matches with a link to its page', async () => {
    renderWithApp(<MatchesLayout {...leagueProps()} />);
    const select = screen.getByRole('combobox', { name: "Show one team's matches" });
    expect([...select.options].map((o) => o.text)).toEqual(['All teams', 'Arsenal', 'Chelsea', 'Everton', 'Tottenham Hotspur']);
    expect(rowLabels()).toHaveLength(3);

    await userEvent.selectOptions(select, '359');
    expect(rowLabels()).toHaveLength(2);
    expect(rowLabels().every((l) => l.includes('Arsenal'))).toBe(true);
    expect(screen.getByText(/Showing/)).toHaveTextContent('Showing 2 of 3 matches');
    expect(screen.getByRole('link', { name: 'Team page' })).toHaveAttribute('href', '/team/359/arsenal');
    // Status tab counts are for the chosen team.
    expect(screen.getByRole('tab', { name: /Upcoming/ })).toHaveTextContent('1');

    await userEvent.click(screen.getByRole('button', { name: /Show all teams, not just Arsenal/ }));
    expect(rowLabels()).toHaveLength(3);
    expect(useAppStore.getState().teamFilter).toBeNull();
  });

  it('typing filters by team name, and a search with no match offers to show all teams', async () => {
    renderWithApp(<MatchesLayout {...leagueProps()} />);
    const search = screen.getByRole('searchbox', { name: 'Search for a team' });

    await userEvent.type(search, 'everton');
    expect(rowLabels()).toEqual([expect.stringMatching(/^Everton – Chelsea/)]);

    await userEvent.clear(search);
    await userEvent.type(search, 'zzz');
    expect(screen.getByText(/No matches for “zzz” this season/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show all teams' }));
    expect(rowLabels()).toHaveLength(3);
    expect(search).toHaveValue('');
  });

  it('keeps the chosen team when the list is shown again (a match popup opening and closing)', async () => {
    const { unmount } = renderWithApp(<MatchesLayout {...leagueProps()} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: "Show one team's matches" }), '363');
    unmount();
    renderWithApp(<MatchesLayout {...leagueProps()} />);
    expect(rowLabels()).toHaveLength(2);
    expect(screen.getByRole('combobox', { name: "Show one team's matches" })).toHaveValue('363');
  });

  it('is cleared when the league, season or day changes', () => {
    const { setTeamFilter, setTeamQuery, setSelectedLeague, setSelectedSeason, setSelectedDate } = useAppStore.getState();
    for (const change of [() => setSelectedLeague('esp.1'), () => setSelectedSeason('2024'), () => setSelectedDate('2026-12-12')]) {
      setTeamFilter({ id: '359', name: 'Arsenal' });
      setTeamQuery('ars');
      change();
      expect(useAppStore.getState().teamFilter).toBeNull();
      expect(useAppStore.getState().teamQuery).toBe('');
    }
    // Setting the same league again (routes do this on every visit) keeps it.
    setTeamFilter({ id: '359', name: 'Arsenal' });
    setSelectedLeague(useAppStore.getState().selectedLeague);
    expect(useAppStore.getState().teamFilter).toEqual({ id: '359', name: 'Arsenal' });
  });

  it('picking a team opens its panel beside the list; closing it shows every team again', async () => {
    renderWithApp(<MatchesLayout {...leagueProps()} />);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByRole('combobox', { name: "Show one team's matches" }), '363');
    const panel = await screen.findByRole('complementary', { name: 'Chelsea' });
    expect(panel.closest('.matches-view-layout')).toHaveClass('has-team-panel');
    await userEvent.click(within(panel).getByRole('button', { name: 'Close Chelsea and show all teams' }));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(useAppStore.getState().teamFilter).toBeNull();
    expect(rowLabels()).toHaveLength(3);

    // Typing alone doesn't pick a team, so no panel for a search.
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search for a team' }), 'chel');
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('is hidden when there are no matches to filter', () => {
    renderWithApp(<MatchesLayout {...props()} />);
    expect(screen.queryByRole('search', { name: 'Team filter' })).not.toBeInTheDocument();
  });
});
