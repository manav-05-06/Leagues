import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithApp } from '../../test/render.jsx';
import { fetchWeekPredictions } from '../../analyticsApi';
import MatchesShell from './MatchesShell.jsx';

const soon = (hours) => new Date(Date.now() + hours * 3600 * 1000).toISOString();
const prediction = (id, league, hours, home, away) => ({
  event_id: id, league, kickoff: soon(hours), pick: 'home', home: { name: home }, away: { name: away },
  win_probability: { home: 0.6, draw: 0.25, away: 0.15 },
});

vi.mock('../../analyticsApi', async (importOriginal) => ({ ...(await importOriginal()), fetchWeekPredictions: vi.fn() }));
vi.mock('../../hooks/useLiveStandings.js', () => ({
  useLiveStandings: () => ({ data: { groups: [{ entries: [
    { rank: 1, team: { id: '359', name: 'Arsenal' }, stats: { played: '15', goalDiff: '+13', points: '34' } },
  ] }] } }),
}));

/** A screen this many pixels wide. */
const screenWidth = (px) => {
  window.matchMedia = (q) => ({
    matches: px >= Number(/min-width: (\d+)px/.exec(q)?.[1] ?? Infinity), addEventListener() {}, removeEventListener() {},
  });
};
const original = window.matchMedia;
afterEach(() => { window.matchMedia = original; vi.clearAllMocks(); });

describe('MatchesShell', () => {
  it('phones: just the page, and nothing extra is loaded', () => {
    screenWidth(390);
    renderWithApp(<MatchesShell season="2026"><p>The matches</p></MatchesShell>);
    expect(screen.getByText('The matches')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Competitions' })).not.toBeInTheDocument();
    expect(fetchWeekPredictions).not.toHaveBeenCalled();
  });

  it('laptops: competitions beside the page, with the open one marked', () => {
    screenWidth(1280);
    renderWithApp(<MatchesShell league="esp.1" season="2026"><p>The matches</p></MatchesShell>);
    const rail = within(screen.getByRole('navigation', { name: 'Competitions' }));
    expect(rail.getByRole('link', { name: 'La Liga' })).toHaveAttribute('aria-current', 'page');
    expect(rail.getByRole('link', { name: 'All Matches' })).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(fetchWeekPredictions).not.toHaveBeenCalled();
  });

  it('big screens: the league’s next predictions and its table on the right', async () => {
    screenWidth(1728);
    fetchWeekPredictions.mockResolvedValue({ matches: [
      prediction('1', 'esp.1', 5, 'Sevilla', 'Getafe'),
      prediction('2', 'eng.1', 4, 'Arsenal', 'Leeds'),
      prediction('3', 'esp.1', -1, 'Girona', 'Betis'),
    ] });
    renderWithApp(<MatchesShell league="esp.1" season="2026"><p>The matches</p></MatchesShell>);
    const side = within(await screen.findByRole('complementary'));
    expect(await side.findByText('Sevilla v Getafe')).toBeInTheDocument();
    expect(side.queryByText('Arsenal v Leeds')).not.toBeInTheDocument(); // another league
    expect(side.queryByText('Girona v Betis')).not.toBeInTheDocument(); // already kicked off
    expect(side.getByRole('link', { name: 'Arsenal' })).toBeInTheDocument();
  });

  it('leaves the right side out when something else needs the room', () => {
    screenWidth(1728);
    renderWithApp(<MatchesShell season="2026" aside={false}><p>The matches</p></MatchesShell>);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });
});
