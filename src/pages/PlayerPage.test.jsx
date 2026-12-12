import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, within, fireEvent } from '@testing-library/react';
import { Routes, Route } from 'react-router-dom';
import { renderWithApp } from '../test/render.jsx';
import { useAppStore } from '../store.js';
import PlayerPage from './PlayerPage.jsx';
import BallonDorPage from './BallonDorPage.jsx';

const api = vi.hoisted(() => ({
  fetchFullPlayerProfile: vi.fn(),
  fetchTeamScheduleRaw: vi.fn(),
  fetchLocalDayMatches: vi.fn(async () => ({ matches: [] })),
  fetchPlayerSeasonLog: vi.fn(async () => []),
  fetchPlayerRecords: vi.fn(async () => ({ records: [], failed: 0 })),
  fetchWikiCareer: vi.fn(async () => null),
  fetchPlayerRecentMatches: vi.fn(),
  fetchPlayerCareerPath: vi.fn(),
  fetchPlayerPhoto: vi.fn(async () => ''),
  fetchPhotoCredit: vi.fn(async () => null),
}));
vi.mock('../api.js', async (importOriginal) => ({ ...(await importOriginal()), ...api }));

const city = { id: '382', displayName: 'Manchester City' };
const MESSI = { id: 45843, displayName: 'Lionel Messi', firstName: 'Lionel', lastName: 'Messi', active: true, dateOfBirth: '1987-06-24T07:00Z', position: { displayName: 'Forward', abbreviation: 'F' }, team: city };
const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString();
const fixture = {
  id: '77', date: inDays(3), league: { slug: 'eng.1', name: 'Premier League' },
  competitions: [{ status: { type: { state: 'pre' } }, competitors: [
    { id: '382', homeAway: 'home', team: city }, { id: '363', homeAway: 'away', team: { id: '363', displayName: 'Chelsea' } }] }],
};
const team = (id, name) => ({ id, name, logo: '' });
const recent = {
  id: '70', date: inDays(-4), home: false, opponent: team('337', 'Brentford'), homeTeam: team('337', 'Brentford'), awayTeam: team('382', 'Manchester City'),
  gf: 1, ga: 1, outcome: 'D', competition: 'Premier League', numbers: { goals: 1, assists: 0, shots: 3, minutes: 78, subIns: 0 },
};

const open = (route) => renderWithApp(
  <Routes>
    <Route path="/player/:id/:name" element={<PlayerPage />} />
    <Route path="/ballon-dor" element={<BallonDorPage />} />
    <Route path="/ballon-dor/:year" element={<BallonDorPage />} />
  </Routes>, { route });

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
  api.fetchFullPlayerProfile.mockResolvedValue({ profile: MESSI, seasonStats: null });
  api.fetchTeamScheduleRaw.mockResolvedValue({ team: city, results: [], fixtures: [fixture] });
  api.fetchPlayerRecentMatches.mockResolvedValue([recent]);
  api.fetchPlayerCareerPath.mockResolvedValue({ clubs: [{ id: '83', name: 'Barcelona', logo: '', years: '2004–2021' }], national: [] });
});

describe('Player page', () => {
  it('draws goals and assists by season, once scrolled to', async () => {
    let scrollTo;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb) { scrollTo = () => cb([{ isIntersecting: true }]); }
      observe() {}
      disconnect() {}
    });
    const entry = (year) => ({ slug: 'eng.1', year, teamId: '382', url: `https://core/${year}` });
    api.fetchPlayerSeasonLog.mockResolvedValue([entry('2024'), entry('2025')]);
    api.fetchPlayerRecords.mockImplementation(async (id, entries) => ({
      records: entries.map((e) => ({ ...e, name: 'Premier League', numbers: { apps: 30, goals: e.year === '2025' ? 12 : 9, assists: e.year === '2025' ? 7 : null, floor: [] } })),
      failed: 0,
    }));
    open('/player/45843/lionel-messi');

    const chart = await screen.findByRole('region', { name: 'Goals and assists by season' });
    // Only the card's season has been asked for so far, not every record.
    await vi.waitFor(() => expect(scrollTo).toBeTruthy());
    expect(api.fetchPlayerRecords.mock.calls.every(([, entries]) => entries.length === 1)).toBe(true);
    scrollTo();
    const columns = await within(chart).findByRole('group', { name: 'Goals and assists by season' });
    const [first, last] = within(columns).getAllByRole('button');
    expect(first.getAttribute('aria-label')).toBe('2024–25: 9 goals, assists not on record, 30 apps');
    expect(last.getAttribute('aria-label')).toBe('2025–26: 12 goals, 7 assists, 30 apps');
    fireEvent.focus(last);
    expect(chart.querySelector('.pt-tip').textContent).toBe('2025–2612 goals7 assists30 apps');
    vi.unstubAllGlobals();
  });

  it('shows the next match, recent matches, career and Ballon d\'Or record', async () => {
    open('/player/45843/lionel-messi');
    expect((await screen.findByRole('link', { name: /Next match: Manchester City v Chelsea/ })).getAttribute('href')).toBe('/match/77/manchester-city-vs-chelsea');
    const matches = await screen.findByRole('region', { name: 'Recent matches' });
    expect(within(matches).getByRole('link', { name: /at Brentford.*Premier League · 78 min.*1 goal.*3 shots.*Drew.*1–1/ }).getAttribute('href')).toBe('/match/70/brentford-vs-manchester-city');
    expect(within(await screen.findByRole('region', { name: 'Career' })).getByText('2004–2021')).toBeTruthy();
    const bdo = await screen.findByRole('region', { name: 'Ballon d\'Or' });
    expect(within(bdo).getByText('8-time winner')).toBeTruthy();
  });

  it('a retired player has no next match and no recent matches', async () => {
    api.fetchPlayerRecentMatches.mockClear();
    api.fetchFullPlayerProfile.mockResolvedValue({ profile: { ...MESSI, active: false }, seasonStats: null });
    open('/player/45843/lionel-messi');
    await screen.findByRole('region', { name: 'Career' });
    expect(screen.queryByRole('link', { name: /Next match/ })).toBeNull();
    expect(api.fetchPlayerRecentMatches).not.toHaveBeenCalled();
  });

  it('a failed match list can be tried again', async () => {
    api.fetchPlayerRecentMatches.mockRejectedValue(new Error('down'));
    open('/player/45843/lionel-messi');
    expect(await screen.findByText(/Couldn't load the recent matches/, {}, { timeout: 4000 })).toBeTruthy();
  });
});

describe('Ballon d\'Or page', () => {
  it('lists every year, and opens one', async () => {
    open('/ballon-dor');
    const row = (await screen.findByRole('link', { name: '1995 full ranking' })).closest('tr');
    expect(within(row).getByText('George Weah')).toBeTruthy();
    expect(screen.getByText(/because of the pandemic/)).toBeTruthy();
  });

  it('a year has its whole ranking; an unknown one says so', async () => {
    const { unmount } = open('/ballon-dor/2025');
    expect(await screen.findByRole('heading', { name: 'Ballon d\'Or 2025' })).toBeTruthy();
    expect(screen.getAllByRole('row').length).toBe(31);
    unmount();
    open('/ballon-dor/1900');
    expect(await screen.findByText('No ranking for that year')).toBeTruthy();
  });
});
