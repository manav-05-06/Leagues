import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp, makeMatch } from '../test/render.jsx';
import { useAppStore } from '../store.js';
import MatchList from './MatchList.jsx';

// Grouped lists look up the live league table: keep these tests off the network.
vi.mock('../hooks/useMatches.js', async (importOriginal) => ({
  ...(await importOriginal()),
  useStandings: () => ({ data: undefined }),
  useHeadToHeadResults: () => null,
  useLiveWindowMatches: () => ({ data: undefined }),
}));

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
});

const matchLinks = () => screen.getAllByRole('link').filter((a) => a.classList.contains('match-row-overlay'));

describe('MatchList', () => {
  it('says so when there are no matches', () => {
    renderWithApp(<MatchList matches={[]} />);
    expect(screen.getByText('No matches found for this selection.')).toBeInTheDocument();
  });

  it('shows live matches first, then upcoming, then results', () => {
    renderWithApp(
      <MatchList
        isFlat
        matches={[
          makeMatch({ id: '1', status: 'finished' }),
          makeMatch({ id: '2', status: 'upcoming', score: null, homeTeam: { id: '1', name: 'Spurs' }, awayTeam: { id: '2', name: 'Everton' } }),
          makeMatch({ id: '3', status: 'live', score: { home: '0', away: '0' }, homeTeam: { id: '3', name: 'Leeds' }, awayTeam: { id: '4', name: 'Fulham' } }),
        ]}
      />,
    );
    const labels = matchLinks().map((a) => a.getAttribute('aria-label'));
    expect(labels[0]).toMatch(/^Leeds 0 – 0 Fulham/);
    expect(labels[1]).toMatch(/^Spurs – Everton/);
    expect(labels[2]).toMatch(/^Arsenal 2 – 1 Chelsea/);
  });

  it('stars and unstars a match', async () => {
    renderWithApp(<MatchList isFlat matches={[makeMatch()]} />);

    await userEvent.click(screen.getByRole('button', { name: 'Save match' }));
    expect(useAppStore.getState().favorites).toEqual(['700001']);
    expect(screen.getByRole('button', { name: 'Remove saved match' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'Remove saved match' }));
    expect(useAppStore.getState().favorites).toEqual([]);
  });

  it('reports which match was opened', async () => {
    const onMatchClick = vi.fn();
    renderWithApp(<MatchList isFlat matches={[makeMatch()]} onMatchClick={onMatchClick} />);

    await userEvent.click(matchLinks()[0]);
    expect(onMatchClick).toHaveBeenCalledWith(expect.objectContaining({ id: '700001' }));
  });

  it('groups by competition and collapses a group', async () => {
    renderWithApp(
      <MatchList
        groupByLeague
        matches={[
          makeMatch({ id: '1' }),
          makeMatch({ id: '2', league: 'LaLiga', leagueSlug: 'esp.1', homeTeam: { id: '83', name: 'Barcelona' }, awayTeam: { id: '86', name: 'Real Madrid' } }),
        ]}
      />,
    );
    const laliga = screen.getByRole('button', { name: /LaLiga/ });
    expect(laliga).toHaveAttribute('aria-expanded', 'true');
    const section = laliga.closest('section');
    expect(within(section).getAllByRole('link').length).toBeGreaterThan(0);

    await userEvent.click(laliga);

    expect(laliga).toHaveAttribute('aria-expanded', 'false');
    expect(within(section).queryByRole('link', { name: /Barcelona/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Premier League/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows 60 matches at a time in the season view', async () => {
    const matches = Array.from({ length: 75 }, (_, i) => makeMatch({
      id: String(i + 1),
      kickoff: new Date(Date.UTC(2026, 7, 1 + i, 15)).toISOString(),
    }));
    renderWithApp(<MatchList matches={matches} />);

    expect(matchLinks()).toHaveLength(60);
    await userEvent.click(screen.getByRole('button', { name: /Show more matches/ }));
    expect(matchLinks()).toHaveLength(75);
    expect(screen.queryByRole('button', { name: /Show more matches/ })).not.toBeInTheDocument();
  });
});
