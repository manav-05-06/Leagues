import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithApp } from '../../test/render.jsx';
import { useLiveStandings } from '../../hooks/useLiveStandings.js';
import MatchOverview from './MatchOverview.jsx';

vi.mock('../../hooks/useLiveStandings.js', () => ({ useLiveStandings: vi.fn() }));
vi.mock('../../hooks/usePlayerPhotos.js', () => ({
  usePlayerPhotos: () => ({ photoFor: (p) => (p.name === 'Bukayo Saka' ? 'https://img/saka.jpg' : ''), isLoading: false }),
}));

const home = { id: '359', name: 'Arsenal', short: 'ARS' };
const away = { id: '349', name: 'AFC Bournemouth', short: 'BOU' };
const kits = { home: '#e00', away: '#000' };

const stat = (name, value) => ({ name, value, displayValue: String(value) });
const athlete = (id, displayName, shortName, jersey, starter, stats) => ({
  athlete: { id, displayName, shortName }, jersey, starter, stats,
});

beforeEach(() => {
  useLiveStandings.mockReset();
  useLiveStandings.mockReturnValue({ data: undefined });
});

const render = (match, summary) => renderWithApp(
  <MatchOverview summary={summary} match={match} home={home} away={away} moments={[]} kits={kits} leagueSlug="eng.1" onPlayerClick={() => {}} onTactics={() => {}} />,
);

describe('MatchOverview', () => {
  it('shows photos in the ratings and leaders, with the shirt number as a badge', () => {
    const summary = {
      rosters: [
        { team: { id: '359' }, homeAway: 'home', roster: [athlete('280555', 'Bukayo Saka', 'B. Saka', '7', true, [stat('totalGoals', 2), stat('appearances', 1)])] },
        { team: { id: '349' }, homeAway: 'away', roster: [athlete('1', 'Djordje Petrovic', 'D. Petrovic', '1', true, [stat('saves', 3), stat('appearances', 1)])] },
      ],
      leaders: [{ team: { id: '359', displayName: 'Arsenal' }, leaders: [{ name: 'goals', displayName: 'Goals', leaders: [{ displayValue: '2', athlete: { id: '280555', displayName: 'Bukayo Saka', shortName: 'B. Saka' } }] }] }],
    };
    const { container } = render({ id: '1', status: 'finished', score: { home: '2', away: '0' }, kickoff: '2026-12-06T15:00:00Z' }, summary);
    const photos = [...container.querySelectorAll('img')].map((i) => i.getAttribute('src'));
    expect(photos.filter((s) => s === 'https://img/saka.jpg').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText('Shirt 7')).toBeTruthy();
    // No photo found: initials, never a broken image.
    expect(container.querySelector('.mc-rating-face .player-photo span')?.textContent || '').not.toBe('');
  });

  it('before kick-off: a countdown and both teams in the league table', () => {
    const entries = [
      { rank: 1, team: { id: '359', name: 'Arsenal', shortName: 'Arsenal' }, stats: { played: '15', goalDiff: '+20', points: '36' } },
      { rank: 2, team: { id: '360', name: 'Manchester City', shortName: 'Man City' }, stats: { played: '15', goalDiff: '+15', points: '31' } },
      { rank: 3, team: { id: '361', name: 'Chelsea', shortName: 'Chelsea' }, stats: { played: '15', goalDiff: '+10', points: '29' } },
      ...[4, 5, 6, 7, 8].map((rank) => ({ rank, team: { id: `t${rank}`, name: `Team ${rank}` }, stats: { played: '15', goalDiff: '0', points: String(30 - rank) } })),
      { rank: 9, team: { id: '349', name: 'AFC Bournemouth', shortName: 'Bournemouth' }, stats: { played: '15', goalDiff: '+1', points: '22' } },
    ];
    useLiveStandings.mockReturnValue({ data: { groups: [{ entries }] } });
    const kickoff = new Date(Date.now() + 2 * 86400000).toISOString();
    render({ id: '2', status: 'upcoming', score: {}, kickoff }, { header: { season: { year: 2026 } } });

    expect(screen.getByText(/Kick-off in 2 days/)).toBeTruthy();
    expect(useLiveStandings).toHaveBeenCalledWith('eng.1', '2026', expect.anything());
    const table = screen.getByRole('table', { name: /League places/ });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.querySelector('td').textContent)).toEqual(['1', '9']);
    expect(rows[1].className).toContain('is-gap');
    expect(screen.getByText('14 pts apart')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Full table' }).getAttribute('href')).toBe('/league/premier-league/table');
  });
});
